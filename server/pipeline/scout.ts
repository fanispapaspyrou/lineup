import Anthropic from "@anthropic-ai/sdk";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { cityById, type City } from "../../src/shared/cities.js";
import { MemoryStore } from "../store/memory.js";
import type { Store } from "../store/store.js";
import { SupabaseStore } from "../store/supabase.js";
import { loadScoutConfig, type ScoutConfig } from "./config.js";
import { enrichPending } from "./enrich.js";
import { FirecrawlFallbackHttp, FirecrawlScraper, ScrapeBudget } from "./firecrawl.js";
import { applyRules } from "./filter.js";
import { FetchHttp, ReplayHttp, type Http } from "./http.js";
import { AnthropicLlm, ReplayLlm, type LlmClient } from "./llm.js";
import { normalizeItem } from "./normalize.js";
import { buildSources } from "./sources/index.js";
import type { ScoutedEvent } from "./types.js";

export interface RunSummary {
  mode: "live" | "replay";
  sources: number;
  itemsFetched: number;
  itemsFiltered: number;
  itemsNew: number;
  extracted: number;
  llmCalls: number;
  costUsd: number;
  errors: string[];
  /** The run row could not be written: the CLI exits non-zero so the scheduled job fails. */
  failed: boolean;
}

export interface PipelineDeps {
  config: ScoutConfig;
  store: Store;
  /** Source adapters' HTTP (plain fetch: feed URLs may hold secret tokens). */
  sourceHttp: Http;
  /** Event pages for extraction; Firecrawl-backed when configured. */
  http: Http;
  llm: LlmClient;
  now: () => Date;
  mode: RunSummary["mode"];
  monthlyBudgetUsd: number;
  /** Firecrawl, when FIRECRAWL_API_KEY is set: renders `render: true` pages; its use is noted. */
  firecrawl?: FirecrawlFallbackHttp;
}

/** Consecutive failed runs of one source before the run reports it as broken. */
export const SOURCE_BROKEN_AFTER = 3;

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function activeCities(store: Store): Promise<City[]> {
  return (await store.activeCityIds())
    .map((id) => cityById(id))
    .filter((city): city is City => city !== undefined);
}

/**
 * One global scouting pass (SPEC "Ingestion"): fetch → normalize → rule filter → dedupe/store →
 * page extraction. Per-user scoring and digests run after it (M2/M5).
 */
export async function runPipeline(deps: PipelineDeps): Promise<RunSummary> {
  const { config, store } = deps;
  const startedAt = deps.now();
  const runId = await store.startRun(startedAt);
  const errors: string[] = [];
  let itemsFetched = 0;
  let itemsFiltered = 0;
  let itemsNew = 0;
  let failed = false;
  const llm = { llmCalls: 0, costUsd: 0, extracted: 0 };
  const sources = buildSources(
    config,
    deps.sourceHttp,
    deps.now,
    await activeCities(store),
    deps.firecrawl ?? null,
  );

  try {
    // Each adapter fails alone; the run continues with the others.
    const survivors: ScoutedEvent[] = [];
    const fetchErrors = new Map<string, string | null>();
    for (const source of sources) {
      try {
        const result = await source.fetch();
        fetchErrors.set(source.name, null);
        errors.push(...result.warnings);
        itemsFetched += result.items.length;
        for (const item of result.items) {
          const event = normalizeItem(item);
          if (applyRules(event, config, startedAt).keep) survivors.push(event);
          else itemsFiltered++;
        }
      } catch (error) {
        fetchErrors.set(source.name, message(error));
        errors.push(`${source.name}: ${message(error)}`);
      }
    }

    for (const [name, error] of fetchErrors) {
      const health = await store.recordSourceRun(name, error, startedAt);
      if (error !== null && health.consecutiveFailures >= SOURCE_BROKEN_AFTER) {
        errors.push(
          `source "${name}" has failed ${String(health.consecutiveFailures)} runs in a row (since ${health.failingSince ?? "?"})`,
        );
      }
    }

    for (const event of survivors) {
      if ((await store.insertIfNew(event, startedAt)) !== null) itemsNew++;
      else {
        // Events stored before their source gave listing text (or whose listing changed) get it now.
        await store.refreshListingText(event);
        // A page a user added by link that the scout also lists is public: everyone sees it.
        await store.promoteToScout(event.canonicalUrl, startedAt);
      }
    }

    await enrichPending(deps, runId, errors, llm);
    if (deps.firecrawl !== undefined) errors.push(...deps.firecrawl.budget.notes());
  } catch (error) {
    errors.push(`pipeline: ${message(error)}`);
    throw error;
  } finally {
    // Always close the run row, so failures are visible in runs.errors.
    await store
      .finishRun(
        runId,
        { itemsFetched, itemsNew, itemsLlm: llm.llmCalls, costUsd: llm.costUsd, errors },
        deps.now(),
      )
      .catch((error: unknown) => {
        errors.push(`finishRun: ${message(error)}`);
        failed = true;
      });
  }

  return {
    mode: deps.mode,
    sources: sources.length,
    itemsFetched,
    itemsFiltered,
    itemsNew,
    extracted: llm.extracted,
    llmCalls: llm.llmCalls,
    costUsd: Math.round(llm.costUsd * 1e6) / 1e6,
    errors,
    failed,
  };
}

const replayConfigSchema = z.strictObject({
  /** Frozen clock for the replay, so fixtures never go stale. */
  now: z.iso.datetime({ offset: true }),
});

/** Offline dependencies: recorded HTTP and LLM fixtures, MemoryStore, frozen clock. */
export async function createReplayDeps(
  replayDir: string,
): Promise<PipelineDeps & { store: MemoryStore; llm: ReplayLlm }> {
  const config = await loadScoutConfig(join(replayDir, "sources.yaml"));
  const replay = replayConfigSchema.parse(
    JSON.parse(await readFile(join(replayDir, "replay.json"), "utf8")),
  );
  const now = new Date(replay.now);
  const http = new ReplayHttp(replayDir);
  return {
    config,
    store: new MemoryStore(),
    sourceHttp: http,
    http,
    llm: new ReplayLlm(replayDir),
    now: () => now,
    mode: "replay",
    monthlyBudgetUsd: 10,
  };
}

export const DEFAULT_MONTHLY_BUDGET_USD = 10;

export function monthlyBudgetFromEnv(env: NodeJS.ProcessEnv): number {
  const raw = env.LLM_MONTHLY_BUDGET_USD;
  if (raw === undefined || raw.trim() === "") return DEFAULT_MONTHLY_BUDGET_USD;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0) {
    throw new Error("LLM_MONTHLY_BUDGET_USD must be a non-negative number");
  }
  return value;
}

/** Extraction calls time out at 25 s (SPEC "Failure handling"). */
const EXTRACTION_TIMEOUT_MS = 25_000;

/** Live dependencies from environment variables (see .env.example). */
export async function createLiveDeps(
  configPath: string,
  env: NodeJS.ProcessEnv,
): Promise<PipelineDeps> {
  const config = await loadScoutConfig(configPath);
  const apiKey = env.ANTHROPIC_API_KEY;
  if (apiKey === undefined || apiKey === "") throw new Error("missing ANTHROPIC_API_KEY");
  const now = (): Date => new Date();
  const store = SupabaseStore.fromEnv(env);
  const sourceHttp = new FetchHttp();
  let http: Http = sourceHttp;
  let firecrawl: FirecrawlFallbackHttp | undefined;
  const firecrawlKey = env.FIRECRAWL_API_KEY;
  if (firecrawlKey !== undefined && firecrawlKey !== "") {
    const budget = new ScrapeBudget(
      store,
      {
        perMonth: config.limits.maxFirecrawlPagesPerMonth,
        perRun: config.limits.maxFirecrawlPagesPerRun,
      },
      now,
    );
    firecrawl = new FirecrawlFallbackHttp(sourceHttp, new FirecrawlScraper(firecrawlKey), budget);
    http = firecrawl;
  }
  return {
    config,
    store,
    sourceHttp,
    http,
    llm: new AnthropicLlm(
      new Anthropic({ apiKey, timeout: EXTRACTION_TIMEOUT_MS, maxRetries: 2 }),
      EXTRACTION_TIMEOUT_MS,
    ),
    now,
    mode: "live",
    monthlyBudgetUsd: monthlyBudgetFromEnv(env),
    ...(firecrawl === undefined ? {} : { firecrawl }),
  };
}
