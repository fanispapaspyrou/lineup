import Anthropic from "@anthropic-ai/sdk";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { ReplayAuth, SupabaseAuth, type Auth } from "../auth/auth.js";
import { FirecrawlFallbackHttp, FirecrawlScraper, ScrapeBudget } from "../pipeline/firecrawl.js";
import { ReplayHttp, type Http } from "../pipeline/http.js";
import { AnthropicLlm, ReplayLlm, type LlmClient } from "../pipeline/llm.js";
import { SafeHttp } from "../pipeline/safe-http.js";
import { monthlyBudgetFromEnv } from "../pipeline/scout.js";
import { MemoryStore } from "../store/memory.js";
import { loadSeedEvents, seedEvents } from "../store/seed.js";
import type { Store } from "../store/store.js";
import { SupabaseStore } from "../store/supabase.js";

/** Everything a request handler talks to; replay mode swaps in offline fakes (AGENTS.md). */
export interface Services {
  store: Store;
  auth: Auth;
  llm: LlmClient;
  /** Fetches pages for add-by-link; a new one per request (its Firecrawl budget is per request). */
  linkHttp: () => Http;
  now: () => Date;
  monthlyBudgetUsd: number;
  /** Replay only: test endpoints under /api/__test/ use these. */
  replay?: { auth: ReplayAuth; llm: ReplayLlm; store: MemoryStore };
}

/** Recorded scoring responses and a frozen clock for E2E (SPEC "End-to-end acceptance test"). */
export const REPLAY_APP_DIR = "fixtures/replay-app";

/** Firecrawl for add-by-link: one page per request, inside the scout's monthly cap. */
const LINK_FIRECRAWL_LIMITS = { perRun: 1, perMonth: 500 };

/** Scoring runs inside a 60 s function next to the page waiting on it: fail fast to the heuristic. */
const SCORING_TIMEOUT_MS = 20_000;

export async function createReplayServices(dir = REPLAY_APP_DIR): Promise<Services> {
  const config = z
    .strictObject({ now: z.iso.datetime({ offset: true }) })
    .parse(JSON.parse(await readFile(join(dir, "replay.json"), "utf8")));
  const now = new Date(config.now);
  const store = new MemoryStore();
  await seedEvents(store, await loadSeedEvents(), now);
  const auth = new ReplayAuth();
  const llm = new ReplayLlm(dir);
  const http = new ReplayHttp(dir);
  return {
    store,
    auth,
    llm,
    linkHttp: () => http,
    now: () => now,
    monthlyBudgetUsd: 10,
    replay: { auth, llm, store },
  };
}

function required(env: NodeJS.ProcessEnv, ...names: string[]): string {
  for (const name of names) {
    const value = env[name];
    if (value !== undefined && value !== "") return value;
  }
  throw new Error(`missing ${names.join(" or ")}`);
}

export function createLiveServices(env: NodeJS.ProcessEnv): Services {
  const url = required(env, "SUPABASE_URL", "VITE_SUPABASE_URL");
  const anonKey = required(env, "SUPABASE_ANON_KEY", "VITE_SUPABASE_ANON_KEY");
  const apiKey = required(env, "ANTHROPIC_API_KEY");
  const store = SupabaseStore.fromEnv(env);
  const firecrawlKey = env.FIRECRAWL_API_KEY ?? "";
  const linkHttp = (): Http => {
    const safe = new SafeHttp();
    if (firecrawlKey === "") return safe;
    // A page that refuses us (401/403/429) is read once through Firecrawl, within the monthly cap.
    const budget = new ScrapeBudget(store, LINK_FIRECRAWL_LIMITS, () => new Date());
    return new FirecrawlFallbackHttp(safe, new FirecrawlScraper(firecrawlKey), budget, {
      rememberFailures: false,
    });
  };
  return {
    store,
    linkHttp,
    auth: new SupabaseAuth(url, anonKey),
    llm: new AnthropicLlm(
      new Anthropic({ apiKey, timeout: SCORING_TIMEOUT_MS, maxRetries: 1 }),
      SCORING_TIMEOUT_MS,
    ),
    now: () => new Date(),
    monthlyBudgetUsd: monthlyBudgetFromEnv(env),
  };
}

/** Builds the services once per process, on first use (so /api/health needs no secrets). */
export function lazyServices(create: () => Services | Promise<Services>): () => Promise<Services> {
  let services: Promise<Services> | undefined;
  return () => {
    services ??= Promise.resolve()
      .then(create)
      .catch((error: unknown) => {
        services = undefined;
        throw error;
      });
    return services;
  };
}
