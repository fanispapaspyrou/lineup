import type { Store } from "../store/store.js";
import type { ScoutConfig } from "./config.js";
import {
  buildPrompt,
  decideStatus,
  undatedClosesAt,
  extractionSchema,
  parseExtraction,
  validateExtraction,
  worthEscalating,
  type Extraction,
  type Validated,
} from "./extract.js";
import { HttpError, MAX_PAGE_BYTES, type Http } from "./http.js";
import { UnsafeUrlError } from "./safe-http.js";
import {
  costUsd,
  HAIKU,
  LlmError,
  SONNET,
  worstCaseCostUsd,
  type LlmClient,
  type LlmEffort,
  type LlmModel,
} from "./llm.js";
import { publicUrl } from "./normalize.js";
import { listingPage, pageTitle, readPage, type Page } from "./page.js";
import type { StoredEvent } from "./types.js";

/** Unusable LLM answers per page before the event is given up on (each one costs money). */
export const MAX_EXTRACT_ATTEMPTS = 3;

/**
 * Per model: output cap and effort. Haiku is the workhorse, at high effort (thinking counts against
 * the cap); Sonnet only re-checks weak fields.
 */
const CALL_SETTINGS: Record<LlmModel, { maxTokens: number; effort: LlmEffort }> = {
  [HAIKU]: { maxTokens: 16_000, effort: "high" },
  [SONNET]: { maxTokens: 6_000, effort: "medium" },
};

export type CapHit = "calls" | "budget";

/** Run and month caps (SPEC "Ingestion" step 5: cost guards). */
export class LlmBudget {
  calls = 0;
  spentThisRun = 0;

  private readonly maxCalls: number;
  private readonly monthlyBudgetUsd: number;
  private readonly spentThisMonth: number;

  constructor(maxCalls: number, monthlyBudgetUsd: number, spentThisMonth: number) {
    this.maxCalls = maxCalls;
    this.monthlyBudgetUsd = monthlyBudgetUsd;
    this.spentThisMonth = spentThisMonth;
  }

  /** Null if a call with this worst-case cost fits under both caps. */
  check(worstCaseUsd: number): CapHit | null {
    if (this.calls >= this.maxCalls) return "calls";
    if (this.spentThisMonth + this.spentThisRun + worstCaseUsd > this.monthlyBudgetUsd)
      return "budget";
    return null;
  }

  record(costUsd: number): void {
    this.calls++;
    this.spentThisRun += costUsd;
  }
}

export interface EnrichDeps {
  config: ScoutConfig;
  store: Store;
  http: Http;
  /** SSRF-guarded fetcher for link-origin events during --reextract; never falls back to `http`. */
  linkHttp?: Http;
  /** Raw SSRF-guarded fetcher without Firecrawl: for watched sources and their links. */
  safeHttp?: Http;
  llm: LlmClient;
  now: () => Date;
  /** Global monthly LLM cap (LLM_MONTHLY_BUDGET_USD), summed from llm_calls. */
  monthlyBudgetUsd: number;
}

/** Updated as calls are made, so the run row records the spend even if a later step throws. */
export interface EnrichStats {
  llmCalls: number;
  costUsd: number;
  /** Events that left pending_extraction this run. */
  extracted: number;
  /** Sonnet re-checks made (re-extraction shares the run's cap with the normal pass). */
  escalations?: number;
}

/**
 * Wall-clock limit for extraction in one scout run, so scoring and digests still run inside the
 * GitHub Actions job (45 min) even with high-effort calls one at a time.
 */
export const EXTRACTION_TIME_BUDGET_MS = 15 * 60_000;

/** A gone page won't come back: counted like an unusable LLM answer. Other failures are retried. */
const GONE_STATUSES = new Set([404, 410]);

/** The site refuses automated readers: fall back to the listing text when the source gave one. */
const BLOCKED_STATUSES = new Set([401, 403]);
/**
 * Sources that list a post once and soon drop it (RSS feeds, `page` listings): a blocked post with
 * no text to read fails after MAX_EXTRACT_ATTEMPTS instead of waiting forever.
 */
const NOT_RELISTED = new Set(["rss", "page", "custom"]);

/**
 * A page that can't be reached at all (dead host, timeout, 5xx) is retried for this long since it
 * first failed; then the source's listing text is used instead, if it gave any.
 */
export const UNREACHABLE_LISTING_AFTER_MS = 3 * 86_400_000;
/** With no listing text either, the event is dropped after this long. */
export const UNREACHABLE_DROP_AFTER_MS = 5 * 86_400_000;

/**
 * Setting that holds when an event's page started failing ("" once it answers again). Kept apart
 * from the event's attempt count, which is for unusable answers: outages must not use those up.
 */
function unreachableKey(eventId: number): string {
  return `page-unreachable-since:${String(eventId)}`;
}

/** Blocked pages (with no listing to fall back on) of one source in one run before a warning. */
export const PAGES_BLOCKED_NOTICE_AFTER = 3;

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function monthStart(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

/**
 * Event URLs are stored without "www." (so two spellings dedupe), but some sites answer only on
 * www: when the bare host can't be reached at all, that spelling is tried once. Returns the URL
 * that answered, so links can point at it.
 */
async function fetchPage(http: Http, url: string): Promise<{ url: string; html: string }> {
  try {
    return { url, html: await http.getText(url) };
  } catch (error) {
    const www = new URL(url);
    // An HTTP status means the host answered; a deep subdomain never has a www twin.
    if (
      error instanceof HttpError ||
      error instanceof UnsafeUrlError ||
      www.hostname.startsWith("www.") ||
      www.hostname.split(".").length > 3
    ) {
      throw error;
    }
    www.hostname = `www.${www.hostname}`;
    try {
      return { url: www.href, html: await http.getText(www.href) };
    } catch {
      throw error;
    }
  }
}

type CallResult =
  | {
      kind: "ok";
      extraction: Extraction;
      rawJson: string;
      inputTokens: number;
      outputTokens: number;
      costUsd: number;
    }
  | { kind: "unusable"; reason: string }
  /** The API rejected the request (400): this page's fault, or a setup error hitting every page. */
  | { kind: "rejected"; reason: string }
  | { kind: "capped"; cap: CapHit };

/**
 * SPEC "Ingestion" steps 4–5 for every event waiting for extraction: fetch the page, extract with
 * Haiku (or reuse the cached extraction), validate in code, escalate weak critical fields once to
 * Sonnet (at most maxEscalationsPerRun), then set the status. Errors go into `errors`; an event whose
 * page or LLM call failed stays pending and is retried next run. Never throws for LLM or page errors.
 */
export interface EnrichOptions {
  /**
   * Re-extraction: work only these (requeued) events, and always ask the model again instead of
   * reusing the cached answer, so a prompt-only change takes effect.
   */
  reextractIds?: readonly number[];
  /** With `reextractIds`: leave an event alone unless its own page can be read (no listing text). */
  pageOnly?: boolean;
  /** With `reextractIds`: collects the events whose page the site says was removed (410). */
  removedIds?: number[];
  /**
   * Revalidation: work only these (requeued) events, re-checking their stored answer against the
   * page as it is now with the current validation rules. Never calls the LLM: an event with no
   * stored answer for its page is left alone (it goes back to ready unchanged), and weak fields are
   * not escalated.
   */
  revalidateIds?: readonly number[];
  /**
   * Scoped extraction (e.g. newly discovered custom-source links): work only these pending events,
   * still reusing cached extractions when available.
   */
  onlyIds?: readonly number[];
  /** Real-time deadline (epoch ms) for starting another event; defaults to the run's budget. */
  deadlineAt?: number;
}

export async function enrichPending(
  deps: EnrichDeps,
  runId: number,
  errors: string[],
  stats: EnrichStats,
  options: EnrichOptions = {},
): Promise<void> {
  const { config, store } = deps;
  const startedAt = deps.now();
  const budget = new LlmBudget(
    config.limits.maxLlmCallsPerRun,
    deps.monthlyBudgetUsd,
    await store.llmSpendSince(monthStart(startedAt)),
  );
  let escalations = 0;
  let capHit: CapHit | null = null;
  // 400s are only charged to their events once another call this run worked; two in a row
  // means the request itself is broken (retired model, bad parameter) and nothing is charged.
  let rejectedEvents: number[] = [];
  // Mutated inside call(); an object so control-flow narrowing doesn't assume it never changes.
  const health = { consecutiveRejections: 0, anyCallWorked: false };

  const record = (cost: number): void => {
    budget.record(cost);
    stats.llmCalls = budget.calls;
    stats.costUsd = budget.spentThisRun;
  };
  /** One paid call, logged whatever the outcome. Throws LlmError("systemic") on outages. */
  const call = async (model: LlmModel, event: StoredEvent, page: Page): Promise<CallResult> => {
    const { system, prompt } = buildPrompt(event, page, deps.now());
    const purpose = model === SONNET ? "escalate" : "extract";
    const settings = CALL_SETTINGS[model];
    const worst = worstCaseCostUsd(model, system.length + prompt.length, settings.maxTokens);
    const cap = budget.check(worst);
    if (cap !== null) return { kind: "capped", cap };
    const at = deps.now();
    const reservation = await store.reserveLlmCall(
      { runId, userId: null, purpose, url: page.cacheKey, model, costUsd: worst, at },
      { monthly: { since: monthStart(at), budgetUsd: deps.monthlyBudgetUsd } },
    );
    if (!reservation.ok) return { kind: "capped", cap: "budget" };
    const settle = async (
      outcome: string,
      cost: number,
      usage = { inputTokens: 0, outputTokens: 0 },
    ): Promise<void> => {
      record(cost);
      try {
        await store.settleLlmCall(reservation.id, outcome, usage, cost);
      } catch (error) {
        // A failed settlement leaves the full reservation in place against the shared budget.
        errors.push(`cost settlement: ${message(error)}`);
      }
    };
    let response;
    try {
      response = await deps.llm.complete({
        model,
        url: page.cacheKey,
        system,
        prompt,
        schema: extractionSchema,
        maxTokens: settings.maxTokens,
        effort: settings.effort,
      });
    } catch (error) {
      if (error instanceof LlmError && error.timedOut) {
        // Possibly billed: count the worst case. Then, like any outage, stop LLM work for the run
        // (rethrown below) without charging an attempt to the event.
        await settle("timeout", worst);
        throw error;
      }
      await settle("error", 0);
      if (error instanceof LlmError && error.failure === "request") {
        return { kind: "rejected", reason: error.message };
      }
      throw error;
    }
    const cost = costUsd(model, response.usage);
    health.anyCallWorked = true;
    health.consecutiveRejections = 0;
    const extraction =
      response.text !== null && response.stopReason === "end_turn"
        ? parseExtraction(response.text)
        : null;
    const outcome =
      extraction !== null
        ? "ok"
        : response.stopReason === "end_turn"
          ? "invalid"
          : (response.stopReason ?? "no_output");
    await settle(outcome, cost, response.usage);
    if (extraction === null || response.text === null) {
      return { kind: "unusable", reason: `${model} returned no usable extraction (${outcome})` };
    }
    return {
      kind: "ok",
      extraction,
      rawJson: response.text,
      inputTokens: response.usage.inputTokens,
      outputTokens: response.usage.outputTokens,
      costUsd: cost,
    };
  };

  // Bounded so a large backlog is worked through over several runs.
  const reextract = options.reextractIds;
  const revalidate = options.revalidateIds !== undefined;
  const scopedIds = reextract ?? options.revalidateIds ?? options.onlyIds;
  const pending =
    scopedIds === undefined
      ? await store.eventsPendingExtraction(startedAt, config.limits.maxLlmCallsPerRun * 2)
      : (await Promise.all(scopedIds.map((id) => store.getEvent(id)))).filter(
          (event): event is StoredEvent => event?.status === "pending_extraction",
        );
  // Pages that refused us (401/403): read from listing text, or (no listing) stuck, per source.
  let fromListing = 0;
  const blockedBySource = new Map<string, number>();
  const deadlineAt = options.deadlineAt ?? Date.now() + EXTRACTION_TIME_BUDGET_MS;
  for (const event of pending) {
    if (Date.now() >= deadlineAt) {
      errors.push("extraction time budget reached: remaining events wait for the next run");
      break;
    }
    const label = `extract event ${String(event.id)}`;
    const now = (): Date => deps.now();
    let page: Page;
    /** Where the page really answered, when that isn't its stored URL. */
    let workingUrl: string | null = null;
    /** The page's own name for an event listed only by its URL ("devfest 2027"). */
    let betterTitle: string | null = null;
    try {
      if (event.origin === "link") {
        const fetcher =
          event.source === "custom" ? (deps.safeHttp ?? deps.linkHttp) : deps.linkHttp;
        if (fetcher === undefined) {
          errors.push(`${label}: skipped link event (no SSRF-guarded fetcher configured)`);
          continue;
        }
        const html = await fetcher.getText(event.canonicalUrl);
        if (html.length > MAX_PAGE_BYTES) throw new Error("page too large");
        page = readPage(event.canonicalUrl, html);
      } else {
        const fetched = await fetchPage(deps.http, event.canonicalUrl);
        if (fetched.url !== event.canonicalUrl) workingUrl = fetched.url;
        page = readPage(event.canonicalUrl, fetched.html);
        if (event.source === "page" && event.title === event.title.toLowerCase())
          // "BIOHackathon 2027 · Session 1 | Google Developer Groups": without the site's name.
          betterTitle = pageTitle(fetched.html)?.replace(/\s+\|\s+[^|]+$/, "") ?? null;
        // It answers again: a later outage starts its own count.
        if (await store.getSetting(unreachableKey(event.id)))
          await store.saveSetting(unreachableKey(event.id), "", now());
      }
    } catch (error) {
      if (revalidate) {
        // Revalidation only re-checks: a page that won't load today leaves the event as it was.
        errors.push(`${label}: page fetch failed, left unchanged: ${message(error)}`);
        continue;
      }
      if (error instanceof UnsafeUrlError) {
        errors.push(`${label}: refused unsafe link URL (${error.reason})`);
        if (event.source === "custom") {
          // Non-HTML (e.g. PDF download) or blocked link on a watched page won't become extractable:
          // mark failed right away so it doesn't starve future watched-source announcements.
          await store.failExtraction(event.id, 1, now());
        } else {
          await store.deferExtraction(event.id, now());
        }
        continue;
      }
      const blocked = error instanceof HttpError && BLOCKED_STATUSES.has(error.status);
      const gone = error instanceof HttpError && GONE_STATUSES.has(error.status);
      if (error instanceof HttpError && error.status === 410) options.removedIds?.push(event.id);
      if (
        reextract !== undefined &&
        !gone &&
        (!blocked ||
          options.pageOnly === true ||
          (await store.getExtraction(event.canonicalUrl)) !== null)
      ) {
        // The event already has facts read from its page (thinner listing data must not replace
        // them), or this run is only after the page itself.
        errors.push(`${label}: page fetch failed, left unchanged: ${message(error)}`);
        continue;
      }
      let unreachableMs = 0;
      if (!blocked && !gone) {
        const since = Date.parse((await store.getSetting(unreachableKey(event.id))) ?? "");
        if (Number.isNaN(since)) {
          await store.saveSetting(unreachableKey(event.id), now().toISOString(), now());
        } else unreachableMs = now().getTime() - since;
      }
      if (
        (blocked || unreachableMs >= UNREACHABLE_LISTING_AFTER_MS) &&
        event.listingText !== undefined
      ) {
        // Weaker evidence than the page, but real data: fields it lacks stay unverified.
        page = listingPage(
          event.canonicalUrl,
          event.listingText,
          event.source === "rss" ? "feed" : "listing",
        );
        if (blocked) fromListing++;
        else errors.push(`${label}: page unreachable for days, read from its listing`);
      } else {
        errors.push(`${label}: page fetch failed: ${message(error)}`);
        if (blocked)
          blockedBySource.set(event.source, (blockedBySource.get(event.source) ?? 0) + 1);
        // A gone page counts against the event, and so does a blocked RSS or `page` post with no text
        // to read: feeds and listing pages show only their newest posts, so it would otherwise wait forever. Other sources
        // re-list their events while upcoming (and may gain listing text), so they are just retried.
        // Anything else (site down today) is retried for days, but not forever.
        if (gone || (blocked && NOT_RELISTED.has(event.source))) {
          await store.failExtraction(event.id, MAX_EXTRACT_ATTEMPTS, now());
        } else if (unreachableMs >= UNREACHABLE_DROP_AFTER_MS && event.origin === "scout") {
          await store.failExtraction(event.id, 1, now());
        } else {
          await store.deferExtraction(event.id, now());
        }
        continue;
      }
    }
    if (page.truncated) {
      errors.push(`${label}: page text cut at ${String(page.text.length)} characters`);
    }

    // 1. Haiku's answer: from the cache (extract once per URL) or a new call.
    const stored = reextract === undefined ? await store.getExtraction(page.cacheKey) : null;
    // Listing text is refreshed while the event waits; an answer about an older listing is stale.
    const cached =
      stored !== null && page.kind !== "page" && stored.contentHash !== page.contentHash
        ? null
        : stored;
    const cachedExtraction = cached === null ? null : parseExtraction(cached.rawJson);
    let answer: { model: LlmModel; rawJson: string; extraction: Extraction };
    let spent: { inputTokens: number; outputTokens: number; costUsd: number };
    if (cached !== null && cachedExtraction !== null) {
      answer = {
        model: cached.model === SONNET ? SONNET : HAIKU,
        rawJson: cached.rawJson,
        extraction: cachedExtraction,
      };
      spent = {
        inputTokens: cached.inputTokens,
        outputTokens: cached.outputTokens,
        costUsd: cached.costUsd,
      };
    } else if (revalidate) {
      // No stored answer for this page (it changed into listing text, or was never cached).
      errors.push(`${label}: no stored extraction to revalidate; left unchanged`);
      continue;
    } else {
      let first: CallResult;
      try {
        first = await call(HAIKU, event, page);
      } catch (error) {
        if (!(error instanceof LlmError)) throw error;
        // Outage, auth or rate limit: no other call would work either. Retry everything next run.
        errors.push(`${label}: ${error.message}; LLM work stopped for this run`);
        break;
      }
      if (first.kind === "capped") {
        capHit = first.cap;
        break;
      }
      if (first.kind === "rejected") {
        errors.push(`${label}: ${first.reason}`);
        rejectedEvents.push(event.id);
        // To the back of the queue, so pages that always get a 400 can't block the others.
        await store.deferExtraction(event.id, now());
        if (++health.consecutiveRejections >= 2) {
          errors.push(
            "LLM requests rejected twice in a row: treating it as a setup error; LLM work stopped for this run",
          );
          rejectedEvents = [];
          break;
        }
        continue;
      }
      if (first.kind === "unusable") {
        errors.push(`${label}: ${first.reason}`);
        await store.failExtraction(event.id, MAX_EXTRACT_ATTEMPTS, now());
        continue;
      }
      answer = { model: HAIKU, rawJson: first.rawJson, extraction: first.extraction };
      spent = {
        inputTokens: first.inputTokens,
        outputTokens: first.outputTokens,
        costUsd: first.costUsd,
      };
      // Paid for: cache it now, so a failure below never pays for this page's Haiku call again.
      await store.saveExtraction(
        { url: page.cacheKey, contentHash: page.contentHash, ...answer, ...spent },
        now(),
      );
    }
    let validated: Validated = validateExtraction(answer.extraction, event, page, now());

    // 2. One Sonnet escalation for weak critical fields (also for a cached Haiku answer whose
    //    escalation was postponed by a cap or an outage), at most maxEscalationsPerRun per run.
    if (
      !revalidate &&
      answer.model === HAIKU &&
      worthEscalating(validated) &&
      // If the event is already over, rechecking only access cannot change that.
      (validated.weak.some((field) => field !== "access") ||
        decideStatus(validated.update, validated.isTech, now(), validated.unusedEndsAt) ===
          "ready") &&
      escalations < config.limits.maxEscalationsPerRun
    ) {
      escalations++;
      stats.escalations = (stats.escalations ?? 0) + 1;
      let second: CallResult;
      try {
        second = await call(SONNET, event, page);
      } catch (error) {
        if (!(error instanceof LlmError)) throw error;
        // Haiku's answer is cached; the event stays pending and escalates next run.
        errors.push(`${label}: escalation: ${error.message}; LLM work stopped for this run`);
        break;
      }
      if (second.kind === "ok") {
        spent = {
          inputTokens: spent.inputTokens + second.inputTokens,
          outputTokens: spent.outputTokens + second.outputTokens,
          costUsd: spent.costUsd + second.costUsd,
        };
        const rechecked = validateExtraction(second.extraction, event, page, now());
        // Sonnet's answer replaces Haiku's only if it is at least as well supported.
        if (rechecked.weak.length <= validated.weak.length) {
          validated = rechecked;
          answer = { model: SONNET, rawJson: second.rawJson, extraction: second.extraction };
        }
        // Either way the escalation is done: record it so it isn't repeated.
        await store.saveExtraction(
          {
            url: page.cacheKey,
            contentHash: page.contentHash,
            model: SONNET,
            rawJson: answer.rawJson,
            ...spent,
          },
          now(),
        );
      } else if (second.kind === "capped" && second.cap === "calls") {
        // Next run has fresh call slots: escalate then (Haiku's answer is cached).
        capHit = "calls";
        break;
      } else if (second.kind === "capped") {
        // Budget: Haiku calls may still fit. Keep its answer (weak fields flagged) and carry on.
        errors.push(`${label}: escalation skipped (budget cap)`);
      } else {
        errors.push(`${label}: escalation: ${second.reason}`);
      }
    }

    const status = decideStatus(validated.update, validated.isTech, now(), validated.unusedEndsAt);
    if (
      workingUrl !== null &&
      publicUrl({ ...validated.update, canonicalUrl: event.canonicalUrl }) === event.canonicalUrl
    ) {
      // The stored URL doesn't open for users either: link to the page that does (it has the form).
      validated.update.registerUrl = workingUrl;
    }
    await store.applyExtraction(event.id, validated.update, status, now(), {
      keepRatedAt: revalidate,
      closesAt: undatedClosesAt(validated),
      ...(betterTitle === null ? {} : { title: betterTitle }),
    });
    stats.extracted++;
  }

  if (health.anyCallWorked) {
    for (const eventId of rejectedEvents) {
      await store.failExtraction(eventId, MAX_EXTRACT_ATTEMPTS, deps.now());
    }
  }
  if (fromListing > 0) {
    errors.push(
      `${String(fromListing)} event pages blocked (HTTP 401/403): fell back to the source's listing data`,
    );
  }
  for (const [source, count] of blockedBySource) {
    if (count < PAGES_BLOCKED_NOTICE_AFTER) continue;
    errors.push(
      `${String(count)} event pages from source "${source}" refused us this run (HTTP 401/403). ${
        NOT_RELISTED.has(source)
          ? `Each is tried ${String(MAX_EXTRACT_ATTEMPTS)} times, then dropped.`
          : "They are retried every run."
      }`,
    );
  }
  if (capHit !== null) {
    errors.push(
      capHit === "budget"
        ? `LLM monthly budget ($${deps.monthlyBudgetUsd.toFixed(2)}) reached after ${String(budget.calls)} calls this run: extraction paused`
        : `LLM call cap (${String(config.limits.maxLlmCallsPerRun)}) reached: remaining events wait for the next run`,
    );
  }
}
