import Anthropic from "@anthropic-ai/sdk";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { ReplayAuth, SupabaseAuth, type Auth } from "../auth/auth.js";
import { AnthropicLlm, ReplayLlm, type LlmClient } from "../pipeline/llm.js";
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
  now: () => Date;
  monthlyBudgetUsd: number;
  /** Replay only: test endpoints under /api/__test/ use these. */
  replay?: { auth: ReplayAuth; llm: ReplayLlm; store: MemoryStore };
}

/** Recorded scoring responses and a frozen clock for E2E (SPEC "End-to-end acceptance test"). */
export const REPLAY_APP_DIR = "fixtures/replay-app";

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
  return {
    store,
    auth,
    llm,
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
  return {
    store: SupabaseStore.fromEnv(env),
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
