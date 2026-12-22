import Anthropic from "@anthropic-ai/sdk";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { cityById, type City } from "../../src/shared/cities.js";
import { MemoryStore } from "../store/memory.js";
import type { Store } from "../store/store.js";
import { SupabaseStore } from "../store/supabase.js";
import { loadScoutConfig, type ScoutConfig } from "./config.js";
import { EXTRACTION_TIME_BUDGET_MS, enrichPending, type EnrichStats } from "./enrich.js";
import { prizeCash, STRONG_PRIZE_CASH } from "./extract.js";
import { FirecrawlFallbackHttp, FirecrawlScraper, ScrapeBudget } from "./firecrawl.js";
import { mergeDuplicates } from "./duplicates.js";
import { applyRules } from "./filter.js";
import { FetchHttp, HttpError, ReplayHttp, type Http } from "./http.js";
import { AnthropicLlm, ReplayLlm, type LlmClient } from "./llm.js";
import { normalizeItem } from "./normalize.js";
import { negligiblePrizes, prizesPending } from "./prizes.js";
import { SafeHttp } from "./safe-http.js";
import { pollCustomSources } from "../sources/watched-sources.js";
import { buildSources } from "./sources/index.js";
import type { RegistrationUpdate, ScoutedEvent, StoredEvent } from "./types.js";

export interface RunSummary {
  runId: number;
  mode: "live" | "replay";
  sources: number;
  itemsFetched: number;
  itemsFiltered: number;
  itemsNew: number;
  extracted: number;
  llmCalls: number;
  escalations: number;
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
  /** SSRF-guarded fetcher for re-extracting user-added link events safely. */
  linkHttp?: Http;
  /** Raw SSRF-guarded fetcher without Firecrawl: for polling watched sources safely. */
  safeHttp?: Http;
  llm: LlmClient;
  now: () => Date;
  mode: RunSummary["mode"];
  monthlyBudgetUsd: number;
  /** Firecrawl, when FIRECRAWL_API_KEY is set: renders `render: true` pages; its use is noted. */
  firecrawl?: FirecrawlFallbackHttp;
}

/** Consecutive failed runs of one source before the run reports it as broken. */
export const SOURCE_BROKEN_AFTER = 3;
/** Weekly sources skip live runs when they succeeded less than 6 days ago. */
export const WEEKLY_SOURCE_INTERVAL_MS = 6 * 86_400_000;

function sourceLastRunKey(name: string): string {
  return `source-last-run:${name}`;
}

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
/**
 * A manual re-extraction run (--reextract N) gets a longer extraction window and N more LLM calls,
 * so a backfill finishes in a few runs. Escalations and the monthly budget stay as they are.
 */
export const REEXTRACT_TIME_BUDGET_MS = 40 * 60_000;

export function runLimits(
  limits: ScoutConfig["limits"],
  reextract: number | undefined,
  revalidate = false,
): { limits: ScoutConfig["limits"]; timeBudgetMs: number } {
  if (reextract === undefined || reextract <= 0) {
    // Revalidation makes no LLM calls, but re-reads every ready event's page.
    return {
      limits,
      timeBudgetMs: revalidate ? REEXTRACT_TIME_BUDGET_MS : EXTRACTION_TIME_BUDGET_MS,
    };
  }
  return {
    limits: { ...limits, maxLlmCallsPerRun: limits.maxLlmCallsPerRun + reextract },
    timeBudgetMs: REEXTRACT_TIME_BUDGET_MS,
  };
}

export interface RunOptions {
  /**
   * Re-extract up to this many ready scout events (soonest first) with the current extraction
   * prompt. Events whose re-extraction doesn't finish this run go back to ready unchanged.
   */
  reextract?: number;
  /**
   * With `reextract`: only events whose payoff the prize rules can change (issue #45), not the
   * oldest extractions across the whole database. See `prizeRulesMayChange`.
   */
  prizesOnly?: boolean;
  /**
   * With `reextract`: only events whose current facts came from the source's listing because their
   * page was blocked, to read the page itself now.
   */
  listingOnly?: boolean;
  /**
   * Re-check every ready event's stored extraction against its page with the current validation
   * rules, without LLM calls (after a validation change). Not combined with `reextract`.
   */
  revalidate?: boolean;
}

/**
 * Re-extracted a few at a time: a requeued event is hidden from feeds until it is done, so at most
 * this many are ever out of the feed at once (even if the process is killed). Shares the run's
 * call, escalation and time limits with the normal extraction pass.
 */
export const REEXTRACT_CHUNK = 3;

/** Requeues, re-extracts (fresh calls) and restores ready events in chunks of REEXTRACT_CHUNK. */
async function reextractReady(
  deps: PipelineDeps,
  runId: number,
  errors: string[],
  totals: EnrichStats,
  limit: number,
  now: Date,
  deadlineAt: number,
  pick: { prizesOnly: boolean; listingOnly: boolean },
): Promise<void> {
  const { limits } = deps.config;
  const includeLinks = deps.linkHttp !== undefined;
  const ids = await pickForReextraction(deps.store, now, limit, { includeLinks, ...pick });
  errors.push(`re-extracting ${String(ids.length)} ready events`);
  const stopped = /stopped for this run|monthly budget \(|call cap \(|time budget reached/;
  // A cap, outage or the time budget hit by the normal pass stops re-extraction before it starts.
  if (errors.some((error) => stopped.test(error))) return;
  for (let index = 0; index < ids.length; index += REEXTRACT_CHUNK) {
    // The run's caps are shared with the normal pass: what's left of them, never a fresh set.
    const callsLeft = limits.maxLlmCallsPerRun - totals.llmCalls;
    const escalationsLeft = limits.maxEscalationsPerRun - (totals.escalations ?? 0);
    if (callsLeft <= 0) {
      errors.push(
        `LLM call cap (${String(limits.maxLlmCallsPerRun)}) reached: re-extraction stopped`,
      );
      break;
    }
    const removedIds: number[] = [];
    const chunk = await deps.store.requeueForExtraction(
      ids.slice(index, index + REEXTRACT_CHUNK),
      deps.now(),
      { includeLinks },
    );
    const stats: EnrichStats = { llmCalls: 0, costUsd: 0, extracted: 0, escalations: 0 };
    const before = errors.length;
    try {
      const config = {
        ...deps.config,
        limits: {
          ...limits,
          maxLlmCallsPerRun: callsLeft,
          maxEscalationsPerRun: Math.max(0, escalationsLeft),
        },
      };
      await enrichPending({ ...deps, config }, runId, errors, stats, {
        reextractIds: chunk,
        pageOnly: pick.listingOnly,
        removedIds,
        deadlineAt,
      });
    } finally {
      // Whatever happened, events this chunk didn't finish go back to ready with their old fields.
      await deps.store.restoreReady(chunk, deps.now());
      if (removedIds.length > 0) {
        await deps.store.closeEvents(removedIds, deps.now());
        errors.push(`closed ${String(removedIds.length)} removed events: ${removedIds.join(", ")}`);
      }
      totals.llmCalls += stats.llmCalls;
      totals.costUsd += stats.costUsd;
      totals.extracted += stats.extracted;
      totals.escalations = (totals.escalations ?? 0) + (stats.escalations ?? 0);
    }
    if (errors.slice(before).some((error) => stopped.test(error))) break;
  }
}

/**
 * Revalidates every ready event (scout events, plus link events when the SSRF-guarded fetcher is
 * set) in chunks of REEXTRACT_CHUNK: re-reads the page and re-checks the stored answer with the
 * current rules, with no LLM calls. Events it doesn't finish go back to ready unchanged.
 */
async function revalidateReady(
  deps: PipelineDeps,
  runId: number,
  errors: string[],
  totals: EnrichStats,
  now: Date,
  deadlineAt: number,
): Promise<void> {
  const includeLinks = deps.linkHttp !== undefined;
  const ids = (await deps.store.readyEvents(now))
    .filter((event) => event.origin === "scout" || includeLinks)
    .map((event) => event.id);
  const before = errors.length;
  let revalidated = 0;
  for (let index = 0; index < ids.length; index += REEXTRACT_CHUNK) {
    if (Date.now() >= deadlineAt) {
      errors.push("revalidation time budget reached: run it again to finish");
      break;
    }
    const chunk = await deps.store.requeueForExtraction(
      ids.slice(index, index + REEXTRACT_CHUNK),
      deps.now(),
      { includeLinks },
    );
    const stats: EnrichStats = { llmCalls: 0, costUsd: 0, extracted: 0 };
    try {
      await enrichPending(deps, runId, errors, stats, { revalidateIds: chunk, deadlineAt });
    } finally {
      await deps.store.restoreReady(chunk, deps.now());
      revalidated += stats.extracted;
      totals.llmCalls += stats.llmCalls;
      totals.costUsd += stats.costUsd;
    }
  }
  const stillReady = new Set((await deps.store.readyEvents(deps.now())).map((event) => event.id));
  const closed = ids.filter((id) => !stillReady.has(id)).length;
  errors.splice(
    before,
    0,
    `revalidated ${String(revalidated)} of ${String(ids.length)} ready events (${String(closed)} no longer ready)`,
  );
}

/**
 * Whether the prize rules (issue #45) may change this event's stored payoff: a hackathon or
 * competition with negligible prizes still rated above 0, prizes still to be announced rated 0, a
 * payoff of 2+ that its prizes' cash no longer supports (totals across past editions, credit
 * pools), or an online one with no payoff rating (the online cap reads only a rated payoff).
 */
export function prizeRulesMayChange(
  event: Pick<StoredEvent, "type" | "prizes" | "payoff" | "isOnline">,
): boolean {
  if (event.type !== "hackathon" && event.type !== "competition") return false;
  const { payoff, prizes } = event;
  if (payoff === null) return event.isOnline;
  if (payoff > 0 && negligiblePrizes(prizes)) return true;
  if (payoff === 0 && prizesPending(prizes)) return true;
  return payoff >= 2 && prizes !== null && (prizeCash(prizes) ?? 0) < STRONG_PRIZE_CASH;
}

/** Events whose latest answer came from the source's listing text, not from their own page. */
async function readFromListing(
  store: PipelineDeps["store"],
  events: readonly StoredEvent[],
): Promise<StoredEvent[]> {
  const found: StoredEvent[] = [];
  for (const event of events) {
    const listing = await store.getExtraction(`${event.canonicalUrl}#listing`);
    if (listing === null) continue;
    const page = await store.getExtraction(event.canonicalUrl);
    if (page === null || (page.createdAt ?? "") < (listing.createdAt ?? "")) found.push(event);
  }
  return found;
}

/** Each ready event's page is checked once in this many runs (two runs a day: once a week). */
export const GONE_CHECK_RUNS = 14;
const RUN_INTERVAL_MS = 12 * 3_600_000;
const GONE_CHECK_CONCURRENCY = 4;
const GONE_CHECK_BUDGET_MS = 90_000;

async function isGone(http: Http, url: string): Promise<boolean> {
  try {
    await http.getText(url);
    return false;
  } catch (error) {
    // Only the site saying so counts: a timeout, a block or an outage is not a removed event.
    return error instanceof HttpError && (error.status === 404 || error.status === 410);
  }
}

/**
 * Closes ready scout events whose page now answers 404 or 410 twice: cancelled hackathons and
 * filled internships otherwise stay in feeds until their date passes, or forever when undated. Plain
 * fetches only (no Firecrawl, no LLM), a slice of the events each run.
 */
export async function closeGoneEvents(store: Store, http: Http, now: Date): Promise<StoredEvent[]> {
  const slice = Math.floor(now.getTime() / RUN_INTERVAL_MS) % GONE_CHECK_RUNS;
  const queue = (await store.readyEvents(now)).filter(
    (event) => event.origin === "scout" && event.id % GONE_CHECK_RUNS === slice,
  );
  const deadline = Date.now() + GONE_CHECK_BUDGET_MS;
  const suspects: StoredEvent[] = [];
  const worker = async (): Promise<void> => {
    for (let event = queue.shift(); event !== undefined; event = queue.shift()) {
      if (Date.now() >= deadline) return;
      if (await isGone(http, event.canonicalUrl)) suspects.push(event);
    }
  };
  await Promise.all(Array.from({ length: GONE_CHECK_CONCURRENCY }, worker));
  const gone: StoredEvent[] = [];
  for (const event of suspects) {
    if (await isGone(http, event.canonicalUrl)) gone.push(event);
  }
  await store.closeEvents(
    gone.map((event) => event.id),
    now,
  );
  return gone;
}

/** More missing events than this share of a source's own (and than 10) is a broken listing. */
const DELISTED_MAX_SHARE = 0.2;

/**
 * Closes a source's upcoming events that its complete listing no longer has, two runs in a row:
 * hackathons their organisers deleted, on sites whose pages block us (Devpost). Returns run notes.
 */
export async function closeDelisted(
  store: Store,
  source: string,
  listed: ReadonlySet<string>,
  now: Date,
): Promise<string[]> {
  const own = (await store.readyEvents(now)).filter(
    (event) => event.origin === "scout" && event.source === source,
  );
  const missing = own.filter((event) => !listed.has(event.sourceId)).map((event) => event.id);
  if (missing.length > Math.max(10, own.length * DELISTED_MAX_SHARE)) {
    return [`${source}: ${String(missing.length)} events missing from its listing, none closed`];
  }
  const key = `delisted:${source}`;
  const before = new Set(((await store.getSetting(key)) ?? "").split(","));
  const removed = missing.filter((id) => before.has(String(id)));
  await store.closeEvents(removed, now);
  await store.saveSetting(key, missing.filter((id) => !removed.includes(id)).join(","), now);
  return removed.length === 0
    ? []
    : [`closed ${String(removed.length)} events ${source} no longer lists: ${removed.join(", ")}`];
}

/**
 * Ready events to re-extract: events never extracted with the payoff/hands-on ratings first (so
 * repeated runs finish that rollout instead of redoing the same events, including ones whose page
 * had nothing to rate), then the longest-ago extracted, then, when includeLinks is true, link
 * events (few, often undated), then scout events soonest first.
 */
export async function pickForReextraction(
  store: PipelineDeps["store"],
  now: Date,
  limit: number,
  options: { includeLinks?: boolean; prizesOnly?: boolean; listingOnly?: boolean } = {},
): Promise<number[]> {
  const ready = await store.readyEvents(now);
  return (options.listingOnly === true ? await readFromListing(store, ready) : ready)
    .filter((event) => event.origin === "scout" || options.includeLinks === true)
    .filter((event) => options.prizesOnly !== true || prizeRulesMayChange(event))
    .sort((a, b) => {
      const aRated = a.ratedAt === undefined ? 0 : 1;
      const bRated = b.ratedAt === undefined ? 0 : 1;
      if (aRated !== bRated) return aRated - bRated;
      // Among rated events, the longest ago first: repeated runs always reach the oldest extractions.
      const byRated = (a.ratedAt ?? "").localeCompare(b.ratedAt ?? "");
      if (byRated !== 0) return byRated;
      const aLink = a.origin === "link" ? 0 : 1;
      const bLink = b.origin === "link" ? 0 : 1;
      if (aLink !== bLink) return aLink - bLink;
      return (a.startsAt ?? "9999").localeCompare(b.startsAt ?? "9999") || a.id - b.id;
    })
    .slice(0, limit)
    .map((event) => event.id);
}

export async function runPipeline(
  deps: PipelineDeps,
  options: RunOptions = {},
): Promise<RunSummary> {
  const { limits, timeBudgetMs } = runLimits(
    deps.config.limits,
    options.reextract,
    options.revalidate === true,
  );
  deps = { ...deps, config: { ...deps.config, limits } };
  const { config, store } = deps;
  const startedAt = deps.now();
  const runId = await store.startRun(startedAt);
  const errors: string[] = [];
  let itemsFetched = 0;
  let itemsFiltered = 0;
  let itemsNew = 0;
  let failed = false;
  const llm: EnrichStats = { llmCalls: 0, costUsd: 0, extracted: 0, escalations: 0 };
  const sources =
    options.revalidate === true
      ? []
      : buildSources(
          config,
          deps.sourceHttp,
          deps.now,
          await activeCities(store),
          deps.firecrawl ?? null,
        );

  try {
    // Each adapter fails alone; the run continues with the others.
    const survivors: ScoutedEvent[] = [];
    const registrations = new Map<string, RegistrationUpdate>();
    const priority = { confirmed: 0, open: 1, waitlist: 2, "sold-out": 3, cancelled: 4 };
    /** Complete listings read this run, by source. */
    const listings = new Map<string, Set<string>>();
    const fetchErrors = new Map<string, string | null>();
    for (const source of sources) {
      if (source.cadence === "weekly" && deps.mode === "live") {
        const lastRaw = await store.getSetting(sourceLastRunKey(source.name));
        const lastMs = lastRaw === null ? Number.NaN : Date.parse(lastRaw);
        if (Number.isFinite(lastMs) && startedAt.getTime() - lastMs < WEEKLY_SOURCE_INTERVAL_MS) {
          continue;
        }
      }
      try {
        const result = await source.fetch();
        fetchErrors.set(source.name, null);
        for (const change of result.registrations ?? []) {
          const key = change.source + ":" + change.sourceId;
          const previous = registrations.get(key);
          if (!previous || priority[change.registration] > priority[previous.registration]) {
            registrations.set(key, change);
          }
        }
        if (source.cadence === "weekly" && deps.mode === "live") {
          await store.saveSetting(
            sourceLastRunKey(source.name),
            startedAt.toISOString(),
            startedAt,
          );
        }
        errors.push(...result.warnings);
        if (result.listedIds !== undefined) listings.set(source.name, new Set(result.listedIds));
        itemsFetched += result.items.length;
        for (const item of result.items) {
          const event = normalizeItem(item);
          const rules = applyRules(event, config, startedAt, {
            topicFilter: source.topicFilter === true,
          });
          if (rules.keep) survivors.push(event);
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
      const state = registrations.get(event.source + ":" + event.sourceId)?.registration;
      if (state === "sold-out" || state === "cancelled") {
        itemsFiltered++;
        continue;
      }
      if ((await store.insertIfNew(event, startedAt)) !== null) itemsNew++;
      else {
        // Events stored before their source gave listing text (or whose listing changed) get it now.
        await store.refreshListingText(event, startedAt);
        // A page a user added by link that the scout also lists is public: everyone sees it.
        await store.promoteToScout(event.canonicalUrl, startedAt);
      }
    }

    if (registrations.size) await store.refreshRegistrations([...registrations.values()]);
    const deadlineAt = Date.now() + timeBudgetMs;
    if (options.revalidate === true) {
      // Maintenance only. Never fetch paid fallbacks, ingest new items or poll watched sources.
      const rawDeps = { ...deps };
      if (deps.firecrawl !== undefined) {
        rawDeps.http = deps.sourceHttp;
        if (deps.safeHttp) rawDeps.linkHttp = deps.safeHttp;
        else delete rawDeps.linkHttp;
      }
      await revalidateReady(rawDeps, runId, errors, llm, startedAt, deadlineAt);
    } else {
      await enrichPending(deps, runId, errors, llm, { deadlineAt });
      itemsNew += await pollCustomSources(deps, runId, errors, llm, startedAt, deadlineAt);
      if (options.reextract !== undefined && options.reextract > 0) {
        await reextractReady(deps, runId, errors, llm, options.reextract, startedAt, deadlineAt, {
          prizesOnly: options.prizesOnly === true,
          listingOnly: options.listingOnly === true,
        });
      }
    }
    // Events whose page the site has removed. Housekeeping, like the two steps below.
    if (options.revalidate !== true) {
      try {
        const gone = await closeGoneEvents(deps.store, deps.sourceHttp, deps.now());
        if (gone.length > 0) {
          errors.push(
            `closed ${String(gone.length)} events whose page is gone: ${gone.map((event) => String(event.id)).join(", ")}`,
          );
        }
        for (const [source, listed] of listings) {
          errors.push(...(await closeDelisted(deps.store, source, listed, deps.now())));
        }
      } catch (error) {
        errors.push(`checking for removed pages failed: ${String(error)}`);
      }
    }
    // Undated events whose year-less page dates have now passed (SPEC Ingestion step 4).
    // Housekeeping: a failure here is reported, never allowed to stop scoring or digests.
    try {
      const expired = await deps.store.closeExpired(deps.now());
      if (expired > 0) errors.push(`closed ${String(expired)} undated events whose dates passed`);
    } catch (error) {
      errors.push(`closing expired undated events failed: ${String(error)}`);
    }
    // The same event listed twice (two sources, or one under two titles): keep the fuller copy.
    try {
      const merged = await mergeDuplicates(deps.store, deps.now());
      if (merged > 0) errors.push(`merged ${String(merged)} duplicate listings`);
    } catch (error) {
      errors.push(`merging duplicate listings failed: ${String(error)}`);
    }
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
    runId,
    mode: deps.mode,
    sources: sources.length,
    itemsFetched,
    itemsFiltered,
    itemsNew,
    extracted: llm.extracted,
    llmCalls: llm.llmCalls,
    escalations: llm.escalations ?? 0,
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

/** €25 a month (at ~1.12 USD per euro): AI scoring for ~100 users plus the shared extraction. */
export const DEFAULT_MONTHLY_BUDGET_USD = 28;

export function monthlyBudgetFromEnv(env: NodeJS.ProcessEnv): number {
  const raw = env.LLM_MONTHLY_BUDGET_USD;
  if (raw === undefined || raw.trim() === "") return DEFAULT_MONTHLY_BUDGET_USD;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0) {
    throw new Error("LLM_MONTHLY_BUDGET_USD must be a non-negative number");
  }
  return value;
}

/**
 * Extraction calls time out at 90 s (SPEC "Failure handling"): high effort thinks first, and the
 * scout runs in GitHub Actions, not inside a 60 s function.
 */
const EXTRACTION_TIMEOUT_MS = 90_000;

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
  const safeHttp = new SafeHttp();
  let linkHttp: Http = safeHttp;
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
    const scraper = new FirecrawlScraper(firecrawlKey);
    firecrawl = new FirecrawlFallbackHttp(sourceHttp, scraper, budget);
    http = firecrawl;
    linkHttp = new FirecrawlFallbackHttp(safeHttp, scraper, budget, { rememberFailures: false });
  }
  return {
    config,
    store,
    sourceHttp,
    http,
    linkHttp,
    safeHttp,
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
