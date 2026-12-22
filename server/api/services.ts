import Anthropic from "@anthropic-ai/sdk";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import type { GlobalSourceSummary } from "../../src/shared/api.js";
import { ReplayAuth, SupabaseAuth, type Auth } from "../auth/auth.js";
import { mailFromEnv, type DigestDeps } from "../digest/digest.js";
import { OutboxMailer, ResendMailer } from "../digest/mailer.js";
import { loadScoutConfig, summarizeGlobalSources } from "../pipeline/config.js";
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
  /** Fetches pages for add-by-link; a new one per request (per-request + per-user Firecrawl budget). */
  linkHttp: (userId?: string) => Http;
  /** Raw SSRF-guarded fetcher (NO Firecrawl): for watched sources so private feed URLs never leak. */
  safeHttp: () => Http;
  now: () => Date;
  monthlyBudgetUsd: number;
  /** Read-only summary of curated global sources shown on /sources. */
  globalSources: readonly GlobalSourceSummary[];
  /** Digests (Send now, unsubscribe), or why mail isn't configured: the rest of the app still runs. */
  digest: DigestDeps | { error: string };
  /** Replay only: test endpoints under /api/__test/ use these. */
  replay?: { auth: ReplayAuth; llm: ReplayLlm; store: MemoryStore; outbox: OutboxMailer };
}

/** Fallback list when config/sources.yaml isn't bundled (e.g. serverless); tested against config/sources.yaml. */
export const DEFAULT_GLOBAL_SOURCES: readonly GlobalSourceSummary[] = [
  { name: "Devpost Hackathons", kind: "devpost", cadence: "daily" },
  { name: "Major League Hacking (MLH)", kind: "mlh", cadence: "daily" },
  { name: "HackTrack Europe", kind: "hacktrack", cadence: "daily" },
  { name: "CTFtime (security competitions)", kind: "ctftime", cadence: "daily" },
  { name: "Luma Local Events", kind: "luma-nearby", cadence: "daily" },
  { name: "AUEB Events (Athens)", kind: "page", cadence: "daily", cityId: "athens" },
  { name: "Opportunity Desk", kind: "rss", cadence: "weekly" },
  { name: "International SWE Internships", kind: "github-list", cadence: "weekly" },
  { name: "developers.events (Europe & Online)", kind: "developers-events", cadence: "weekly" },
  { name: "Awesome MLSS Summer Schools", kind: "awesome-mlss", cadence: "weekly" },
  { name: "European Tech Internships", kind: "github-list", cadence: "weekly" },
  { name: "ELLIS AI Events", kind: "page", cadence: "weekly" },
  { name: "SALTO-YOUTH Digital Trainings (Erasmus+)", kind: "page", cadence: "weekly" },
  { name: "CERN Summer Student Programmes", kind: "page", cadence: "weekly" },
  { name: "BEST Courses (Europe)", kind: "page", cadence: "weekly" },
  {
    name: "Archimedes AI Events (Athens)",
    kind: "page",
    cadence: "weekly",
    cityId: "athens",
  },
  {
    name: "NTUA Career Office — Seminars & Schools (Athens)",
    kind: "rss",
    cadence: "weekly",
    cityId: "athens",
  },
  {
    name: "NTUA Career Office — Entrepreneurship (Athens)",
    kind: "rss",
    cadence: "weekly",
    cityId: "athens",
  },
  {
    name: "UoA Informatics & Telecom Events (Athens)",
    kind: "page",
    cadence: "weekly",
    cityId: "athens",
  },
  { name: "Athens Kubernetes Meetup", kind: "ics", cadence: "daily", cityId: "athens" },
  { name: "Global AI Athens", kind: "ics", cadence: "daily", cityId: "athens" },
  { name: "AWS User Group Athens", kind: "ics", cadence: "daily", cityId: "athens" },
  { name: "Angular Athens Meetup", kind: "ics", cadence: "daily", cityId: "athens" },
  { name: "Athens Tech Circle", kind: "luma", cadence: "daily", cityId: "athens" },
  { name: "Vibe & Build (Athens)", kind: "luma", cadence: "daily", cityId: "athens" },
  { name: "Lovable Greece", kind: "luma", cadence: "daily", cityId: "athens" },
  { name: "XenAi Athens", kind: "luma", cadence: "daily", cityId: "athens" },
  { name: "Hackerspace.gr (Athens)", kind: "ics", cadence: "daily", cityId: "athens" },
  { name: "GreeceJS", kind: "ics", cadence: "daily", cityId: "athens" },
  { name: "Developers of Athens", kind: "ics", cadence: "daily", cityId: "athens" },
  { name: "Docker Athens", kind: "ics", cadence: "daily", cityId: "athens" },
  { name: "Greek C++ Meetup (Athens)", kind: "ics", cadence: "daily", cityId: "athens" },
  { name: "ProductTank Athens", kind: "ics", cadence: "daily", cityId: "athens" },
  {
    name: "GDG on Campus — University of Athens",
    kind: "page",
    cadence: "weekly",
    cityId: "athens",
  },
  {
    name: "GDG on Campus — University of West Attica (Athens)",
    kind: "page",
    cadence: "weekly",
    cityId: "athens",
  },
  { name: "ACE AUEB Open Calls (Athens)", kind: "page", cadence: "weekly", cityId: "athens" },
  { name: "API Athens", kind: "ics", cadence: "daily", cityId: "athens" },
  { name: "Athens Python Users Meetup", kind: "ics", cadence: "daily", cityId: "athens" },
  { name: "Athens Ruby Meetup", kind: "ics", cadence: "daily", cityId: "athens" },
  { name: "React Athens Meetup", kind: "ics", cadence: "daily", cityId: "athens" },
  { name: "Athens Software Crafters", kind: "ics", cadence: "daily", cityId: "athens" },
  { name: "GDG Athens", kind: "ics", cadence: "daily", cityId: "athens" },
  { name: "Synnous AI for Business", kind: "ics", cadence: "daily", cityId: "athens" },
  { name: "Flutter Athens", kind: "ics", cadence: "daily", cityId: "athens" },
  { name: "Athens Java", kind: "ics", cadence: "daily", cityId: "athens" },
  { name: "Causal Data Science Athens", kind: "ics", cadence: "daily", cityId: "athens" },
  { name: "BrowserStack QA Athens", kind: "ics", cadence: "daily", cityId: "athens" },
  { name: "AI for Devs Athens", kind: "ics", cadence: "daily", cityId: "athens" },
  {
    name: "AUTh ECE Events (Thessaloniki)",
    kind: "rss",
    cadence: "weekly",
    cityId: "thessaloniki",
  },
  {
    name: "Grok Bot Community Thessaloniki",
    kind: "luma",
    cadence: "weekly",
    cityId: "thessaloniki",
  },
  {
    name: "GDG on Campus — Aristotle University (Thessaloniki)",
    kind: "page",
    cadence: "weekly",
    cityId: "thessaloniki",
  },
  { name: "Thessaloniki DevOps Meetup", kind: "ics", cadence: "weekly", cityId: "thessaloniki" },
  {
    name: "AI Builders SKG (Thessaloniki)",
    kind: "ics",
    cadence: "weekly",
    cityId: "thessaloniki",
  },
  { name: "GDG Cloud Thessaloniki", kind: "ics", cadence: "weekly", cityId: "thessaloniki" },
  {
    name: "Thessaloniki not-only Java Meetup",
    kind: "ics",
    cadence: "weekly",
    cityId: "thessaloniki",
  },
  { name: "Thessaloniki .NET Meetup", kind: "ics", cadence: "weekly", cityId: "thessaloniki" },
  {
    name: "Thessaloniki JavaScript Meetup",
    kind: "ics",
    cadence: "weekly",
    cityId: "thessaloniki",
  },
  { name: "Thessaloniki ReactJS Meetup", kind: "ics", cadence: "weekly", cityId: "thessaloniki" },
  {
    name: "Thessaloniki Software Testing and QA",
    kind: "ics",
    cadence: "weekly",
    cityId: "thessaloniki",
  },
  { name: "UX Thessaloniki Meetup", kind: "ics", cadence: "weekly", cityId: "thessaloniki" },
  { name: "PyThess — Python Thessaloniki", kind: "ics", cadence: "weekly", cityId: "thessaloniki" },
  { name: "UPatras CEID Events (Patras)", kind: "rss", cadence: "weekly", cityId: "patras" },
  {
    name: "DevStaff — Crete Developers (Heraklion)",
    kind: "ics",
    cadence: "weekly",
    cityId: "heraklion",
  },
  { name: "Larissa Developers Meetup", kind: "ics", cadence: "weekly", cityId: "larissa" },
  {
    name: "UTH Digital Systems Events (Larissa)",
    kind: "rss",
    cadence: "weekly",
    cityId: "larissa",
  },
  { name: "Ioannina Technology Meetup", kind: "ics", cadence: "weekly", cityId: "ioannina" },
  { name: "Hack The Box Meetup: Volos", kind: "ics", cadence: "weekly", cityId: "volos" },
];

async function loadGlobalSources(): Promise<readonly GlobalSourceSummary[]> {
  try {
    return summarizeGlobalSources(await loadScoutConfig("config/sources.yaml"));
  } catch {
    return DEFAULT_GLOBAL_SOURCES;
  }
}

/** Replay digests sign unsubscribe links with a fixed secret (never used live). */
const REPLAY_UNSUBSCRIBE_SECRET = "replay-unsubscribe-secret-not-for-live";

/** Recorded scoring responses and a frozen clock for E2E (SPEC "End-to-end acceptance test"). */
export const REPLAY_APP_DIR = "fixtures/replay-app";

/** Firecrawl for add-by-link: one page per request, max 5/day per user, inside the monthly cap. */
const LINK_FIRECRAWL_LIMITS = { perRun: 1, perMonth: 500 };
const DAILY_LINK_FIRECRAWL = 5;

/**
 * Longest single LLM call from the API (60 s function). Callers pass tighter deadlines from their
 * own time budgets: POST /score (SCORE_TIME_BUDGET_MS) and add-by-link (ADD_LINK_BUDGET_MS).
 */
const SCORING_TIMEOUT_MS = 45_000;

export async function createReplayServices(dir = REPLAY_APP_DIR): Promise<Services> {
  const config = z
    .strictObject({ now: z.iso.datetime({ offset: true }) })
    .parse(JSON.parse(await readFile(join(dir, "replay.json"), "utf8")));
  const now = new Date(config.now);
  const store = new MemoryStore();
  await seedEvents(store, await loadSeedEvents(), now);
  const auth = new ReplayAuth((user) => {
    if (user.email !== null) store.setUserEmail(user.id, user.email);
  });
  const llm = new ReplayLlm(dir);
  const http = new ReplayHttp(dir);
  const outbox = new OutboxMailer();
  const globalSources = await loadGlobalSources();
  return {
    store,
    auth,
    llm,
    linkHttp: () => http,
    safeHttp: () => http,
    now: () => now,
    monthlyBudgetUsd: 10,
    globalSources,
    digest: {
      store,
      mailer: outbox,
      now: () => now,
      mail: {
        mode: "all",
        ownerEmail: null,
        unsubscribeSecret: REPLAY_UNSUBSCRIBE_SECRET,
        appUrl: "http://localhost:5173",
      },
    },
    replay: { auth, llm, store, outbox },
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
  const linkHttp = (userId?: string): Http => {
    const safe = new SafeHttp();
    if (firecrawlKey === "") return safe;
    // A page that refuses us (401/403/429) is read once through Firecrawl, within per-user and monthly caps.
    const limits =
      userId === undefined
        ? LINK_FIRECRAWL_LIMITS
        : { ...LINK_FIRECRAWL_LIMITS, perUserDay: { userId, limit: DAILY_LINK_FIRECRAWL } };
    const budget = new ScrapeBudget(store, limits, () => new Date());
    return new FirecrawlFallbackHttp(safe, new FirecrawlScraper(firecrawlKey), budget, {
      rememberFailures: false,
    });
  };
  const mail = mailFromEnv(env);
  return {
    store,
    linkHttp,
    safeHttp: () => new SafeHttp(),
    globalSources: DEFAULT_GLOBAL_SOURCES,
    digest:
      "error" in mail
        ? mail
        : {
            store,
            mailer: new ResendMailer(mail.apiKey, mail.from),
            mail: mail.config,
            now: () => new Date(),
          },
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
