import { monthStart } from "../pipeline/enrich.js";
import {
  buildPrompt,
  decideStatus,
  undatedClosesAt,
  extractionSchema,
  parseExtraction,
  validateExtraction,
  type Extraction,
} from "../pipeline/extract.js";
import { hasOnlyPastYear } from "../pipeline/filter.js";
import { HttpError, MAX_PAGE_BYTES, type Http } from "../pipeline/http.js";
import { costUsd, HAIKU, LlmError, worstCaseCostUsd, type LlmClient } from "../pipeline/llm.js";
import { canonicalUrl } from "../pipeline/normalize.js";
import { pageTitle, readPage } from "../pipeline/page.js";
import { assertSafeUrl, UnsafeUrlError, type UnsafeReason } from "../pipeline/safe-http.js";
import { guessType } from "../pipeline/sources/feed.js";
import { NO_DETAILS, type ScoutedEvent, type StoredEvent } from "../pipeline/types.js";
import { inWindow, isCandidate, tierFor } from "../scoring/match.js";
import { DAILY_SCORE_CALLS, scoreLinkEvent, startOfUtcDay } from "../scoring/score-user.js";
import type { PublicEvent, Store, UserStore } from "../store/store.js";

/**
 * Add an event by pasting its link (SPEC "In scope" 4): canonicalize → cache hit returns the stored
 * event with no LLM call, otherwise fetch (SSRF-guarded, Firecrawl fallback) → extract once →
 * validate → score for this user. The event is private to the users who added it (user_links)
 * until the scout lists it too; the scout never fetches link events (only SafeHttp does).
 */

export interface AddLinkDeps {
  store: Store;
  /** SafeHttp in live mode (wrapped in the Firecrawl fallback when configured); recorded in replay. */
  linkHttp: Http;
  llm: LlmClient;
  now: () => Date;
  monthlyBudgetUsd: number;
}

export type LinkStage = "fetching" | "reading" | "scoring";

export type AddLinkError =
  | UnsafeReason
  | "not_onboarded"
  | "not_found"
  | "fetch_failed"
  | "not_tech"
  | "ended"
  | "too_far"
  | "unreadable"
  | "llm_failed"
  | "budget"
  | "daily_cap"
  | "sold-out"
  | "cancelled"
  | "score_cap"
  | "timeout";

export type AddLinkResult =
  | { ok: true; eventId: number; already: boolean }
  | { ok: false; error: AddLinkError; message: string };

/** 10 add-by-link extractions per user per day (SPEC "Per-user scoring: Cost guards"). */
export const DAILY_LINK_EXTRACTIONS = 10;
/** Overall budget (SPEC "Failure handling: Slow AI response"); Vercel allows 60 s. */
export const ADD_LINK_BUDGET_MS = 45_000;
/** Medium, not high effort: the whole add (fetch, extract, score) must fit in ADD_LINK_BUDGET_MS. */
const MAX_TOKENS = 12_000;
const LINK_EXTRACTION_DEADLINE_MS = 25_000;
const MAX_URL_CHARS = 2_000;

const MESSAGES: Record<AddLinkError, string> = {
  bad_url: "That doesn't look like a web link. Paste the event page's full address.",
  blocked_address: "That address isn't on the public internet.",
  too_many_redirects: "That link redirects too many times.",
  not_html: "That link isn't a web page.",
  too_large: "That page is too large to read.",
  not_onboarded: "Finish setting up your profile first.",
  not_found: "That page doesn't exist (404). Check the link.",
  fetch_failed: "Couldn't open that page. Try again.",
  not_tech:
    "This doesn't look like a tech event page. Paste a link to a specific hackathon, conference, meetup, or program.",
  "sold-out": "This event is sold out.",
  cancelled: "This event was cancelled.",
  ended: "This event has already ended or closed.",
  too_far: "This event is more than 6 months away. Lineup shows it once it's closer.",
  unreadable: "Couldn't read the event details from that page. Try again.",
  llm_failed: "Lineup couldn't read that page just now. Try again.",
  budget: "Lineup is at its AI budget today; try later.",
  daily_cap: "You've added 10 links today. Try again tomorrow.",
  score_cap: "You've reached today's AI scoring limit. Try again after midnight UTC.",
  timeout: "That took too long. Try again.",
};

function fail(error: AddLinkError): AddLinkResult {
  return { ok: false, error, message: MESSAGES[error] };
}

/** Parses what the user pasted; a missing scheme means https. Null when it isn't a URL. */
export function parseLink(raw: string): URL | null {
  const text = raw.trim();
  if (text === "" || text.length > MAX_URL_CHARS || /\s/.test(text)) return null;
  try {
    return new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
}

function toPublic(event: StoredEvent): PublicEvent {
  const { addedBy, listingText, dedupeHash, ...rest } = event;
  return rest;
}

/** A stored event's outcome for this user: shown (and scored), or why it can't be. */
async function settle(
  deps: AddLinkDeps,
  mine: UserStore,
  event: StoredEvent,
  onStage: (stage: LinkStage) => void,
  /** This request created the event: it can't have been in the lineup before. */
  created = false,
): Promise<AddLinkResult> {
  // Another listing of the same event was kept instead: that's the one to show. A kept copy can
  // itself be merged later, so follow a few hops.
  for (let hop = 0; event.status === "duplicate" && hop < 3; hop++) {
    const kept = await deps.store.keptCopyOf(event.id);
    if (kept === null) return fail("unreadable");
    event = kept;
  }
  if (event.registration === "sold-out" || event.registration === "cancelled")
    return fail(event.registration);
  if (event.status === "rejected") return fail("not_tech");
  if (event.status === "closed") return fail("ended");
  if (event.status === "extraction_failed") return fail("unreadable");
  if (event.status !== "ready") return fail("unreadable");
  const now = deps.now();
  if (!inWindow(event, now)) {
    const nowMs = now.getTime();
    const deadlinePassed = event.applyDeadline !== null && Date.parse(event.applyDeadline) < nowMs;
    const end = event.endsAt ?? event.startsAt;
    const ended = end !== null && Date.parse(end) < nowMs;
    const pastYear =
      event.applyDeadline === null && end === null && hasOnlyPastYear(event.title, now);
    return fail(deadlinePassed || ended || pastYear ? "ended" : "too_far");
  }
  // "Already in your lineup" only if it was there: added by them before, or a scouted event their
  // filters show. Linking first also makes a private link event visible to them (RLS).
  const [links, statuses, profile] = await Promise.all([
    mine.linkEventIds(),
    mine.statuses(),
    deps.store.getProfile(mine.userId),
  ]);
  const existingStatus = statuses.get(event.id);
  const removed = existingStatus === "dismissed" || existingStatus === "hidden";
  let already = !created && !removed && links.has(event.id);
  if (!created && !already && !removed && event.origin === "scout" && profile !== null) {
    already = isCandidate(event, profile, tierFor(event, profile.cityId), undefined, now);
  }
  await deps.store.addUserLink(mine.userId, event.id, now);
  // Pasting a dismissed or permanently removed event means the user wants it back.
  if (removed) await mine.setStatus(event.id, null, now);
  onStage("scoring");
  // Scoring falls back to a Quick match by itself; the event is added either way.
  await scoreLinkEvent(deps, mine.userId, toPublic(event));
  return { ok: true, eventId: event.id, already };
}

type Extracted = { kind: "ok"; extraction: Extraction } | { kind: "error"; error: AddLinkError };

/** Haiku's answer for the page: cached per URL, else one budgeted, logged call. */
async function extract(
  deps: AddLinkDeps,
  userId: string,
  event: StoredEvent,
  page: ReturnType<typeof readPage>,
): Promise<Extracted> {
  const { store } = deps;
  const cached = await store.getExtraction(page.cacheKey);
  const fromCache = cached === null ? null : parseExtraction(cached.rawJson);
  if (fromCache !== null) return { kind: "ok", extraction: fromCache };

  const now = deps.now();
  const { system, prompt } = buildPrompt(event, page, now);
  const worst = worstCaseCostUsd(HAIKU, system.length + prompt.length, MAX_TOKENS);
  const reservation = await store.reserveLlmCall(
    {
      runId: null,
      userId,
      purpose: "extract",
      url: page.cacheKey,
      model: HAIKU,
      costUsd: worst,
      at: deps.now(),
    },
    {
      daily: { since: startOfUtcDay(now), limit: DAILY_LINK_EXTRACTIONS },
      monthly: { since: monthStart(now), budgetUsd: deps.monthlyBudgetUsd },
    },
  );
  if (!reservation.ok) return { kind: "error", error: reservation.reason };

  let outcome = "ok";
  let timedOut = false;
  let usage = { inputTokens: 0, outputTokens: 0 };
  let extraction: Extraction | null = null;
  let rawJson: string | null = null;
  try {
    const response = await deps.llm.complete({
      model: HAIKU,
      url: page.cacheKey,
      system,
      prompt,
      schema: extractionSchema,
      maxTokens: MAX_TOKENS,
      effort: "medium",
      // Leaves room for the page fetch before and the scoring call after (LINK_SCORE_TIME_BUDGET_MS).
      deadlineMs: LINK_EXTRACTION_DEADLINE_MS,
    });
    usage = response.usage;
    rawJson = response.text;
    extraction =
      response.text !== null && response.stopReason === "end_turn"
        ? parseExtraction(response.text)
        : null;
    if (extraction === null)
      outcome =
        response.stopReason === "end_turn" ? "invalid" : (response.stopReason ?? "no_output");
  } catch (error) {
    outcome = "error";
    if (!(error instanceof LlmError)) throw error;
    timedOut = error.timedOut;
    console.error("add-by-link extraction:", error.message);
  }
  // A timed-out call may still be billed: count its worst case against the monthly cap.
  const cost = timedOut ? worst : costUsd(HAIKU, usage);
  await store
    .settleLlmCall(
      reservation.id,
      outcome,
      { inputTokens: usage.inputTokens, outputTokens: usage.outputTokens },
      cost,
    )
    .catch((error: unknown) => {
      console.error(
        "add-by-link: cost log failed:",
        error instanceof Error ? error.message : error,
      );
    });
  if (outcome === "error") return { kind: "error", error: "llm_failed" };
  if (extraction === null || rawJson === null) return { kind: "error", error: "unreadable" };
  // Paid for: cache it, so the same page is never extracted twice.
  await store.saveExtraction(
    {
      url: page.cacheKey,
      contentHash: page.contentHash,
      model: HAIKU,
      rawJson,
      ...usage,
      costUsd: cost,
    },
    deps.now(),
  );
  return { kind: "ok", extraction };
}

async function addByLinkUnbounded(
  deps: AddLinkDeps,
  mine: UserStore,
  raw: string,
  onStage: (stage: LinkStage) => void,
): Promise<AddLinkResult> {
  const { store } = deps;
  const userId = mine.userId;
  const parsed = parseLink(raw);
  if (parsed === null) return fail("bad_url");
  try {
    assertSafeUrl(parsed);
  } catch (error) {
    if (error instanceof UnsafeUrlError) return fail(error.reason);
    throw error;
  }
  const profile = await store.getProfile(userId);
  if (profile === null) return fail("not_onboarded");
  const url = canonicalUrl(parsed.toString());

  // Cache: a known URL never costs an extraction call.
  // A merged duplicate answers with the listing that was kept (and its scores).
  const cached = await store.eventByUrl(url);
  const known =
    cached?.status === "duplicate" ? ((await store.keptCopyOf(cached.id)) ?? cached) : cached;
  if (known?.registration === "sold-out" || known?.registration === "cancelled")
    return fail(known.registration);
  const existingScores = await store.scoresFor(userId);
  const alreadyFresh =
    known !== null &&
    existingScores.some(
      (score) =>
        score.eventId === known.id &&
        score.model === "haiku" &&
        score.profileHash === profile.profileHash,
    );
  if (!alreadyFresh) {
    const scoreCalls = await store.llmCallsSince(userId, "score", startOfUtcDay(deps.now()), {
      interactiveOnly: true,
    });
    if (scoreCalls >= DAILY_SCORE_CALLS) return fail("score_cap");
  }
  if (known !== null && known.status !== "pending_extraction")
    return settle(deps, mine, known, onStage);

  // Enforce daily extraction and monthly budget caps before fetching (and before any Firecrawl fallback).
  const cachedExtraction = await store.getExtraction(url);
  if (cachedExtraction === null || parseExtraction(cachedExtraction.rawJson) === null) {
    const now = deps.now();
    const used = await store.llmCallsSince(userId, "extract", startOfUtcDay(now));
    if (used >= DAILY_LINK_EXTRACTIONS) return fail("daily_cap");
    if ((await store.llmSpendSince(monthStart(now))) >= deps.monthlyBudgetUsd)
      return fail("budget");
  }

  onStage("fetching");
  let html: string;
  try {
    // The address as pasted: the canonical form (https, no www) is only the cache key.
    html = await deps.linkHttp.getText(parsed.toString());
    // Firecrawl's render skips SafeHttp's size check.
    if (html.length > MAX_PAGE_BYTES) return fail("too_large");
  } catch (error) {
    if (error instanceof UnsafeUrlError) return fail(error.reason);
    if (error instanceof HttpError && (error.status === 404 || error.status === 410))
      return fail("not_found");
    console.error("add-by-link fetch:", error instanceof Error ? error.message : error);
    return fail("fetch_failed");
  }

  onStage("reading");
  const page = readPage(url, html);
  const title = pageTitle(html) ?? parsed.hostname.replace(/^www\./, "");
  const scouted: ScoutedEvent = {
    source: "link",
    sourceId: url,
    canonicalUrl: url,
    dedupeHash: null,
    title,
    organiser: null,
    type: guessType(title) ?? "other",
    startsAt: null,
    endsAt: null,
    timezone: "UTC",
    locationText: "",
    isOnline: false,
    scoutedCityId: null,
    accessType: null,
    registerUrl: null,
    prizes: null,
    tags: [],
    unverifiedFields: [],
  };
  const draft: StoredEvent = {
    ...scouted,
    ...NO_DETAILS,
    id: known?.id ?? 0,
    status: "pending_extraction",
    origin: "link",
    addedBy: userId,
  };
  const extracted = await extract(deps, userId, known ?? draft, page);
  if (extracted.kind === "error") return fail(extracted.error);
  const validated = validateExtraction(extracted.extraction, known ?? draft, page, deps.now());
  // Require a confirmed tech event/program plus concrete event details, so company homepages,
  // blog posts and repos are rejected cleanly.
  // Only verified details count: an unconfirmed value is kept on the card, but can't make a
  // homepage look like an event.
  const { update } = validated;
  const verified = (value: unknown, flag: string): boolean =>
    value !== null && !update.unverifiedFields.includes(flag);
  const hasEventDetails =
    verified(update.startsAt, "dates") ||
    verified(update.applyDeadline, "deadline") ||
    verified(update.accessType, "access") ||
    verified(update.registerSteps, "steps") ||
    update.summary !== null;
  const status = decideStatus(
    update,
    validated.isTech && validated.isTechConfirmed && hasEventDetails,
    deps.now(),
    validated.unusedEndsAt,
  );

  let id = known?.id ?? null;
  // A link event still pending was cut off before anyone saw it: it counts as new for "already".
  const created = known === null || known.origin === "link";
  if (id === null) {
    id = await store.insertIfNew(scouted, deps.now(), { origin: "link", addedBy: userId });
    // Someone else added the same URL meanwhile: use theirs.
    if (id === null) {
      const theirs = await store.eventByUrl(url);
      if (theirs === null) return fail("unreadable");
      return settle(deps, mine, theirs, onStage);
    }
    // Linked at once: if the next write never happens (timeout, crash), a re-paste finds it.
    await store.addUserLink(userId, id, deps.now());
  }
  await store.applyExtraction(id, validated.update, status, deps.now(), {
    closesAt: undatedClosesAt(validated),
  });
  const stored = await store.getEvent(id);
  if (stored === null) return fail("unreadable");
  return settle(deps, mine, stored, onStage, created);
}

/** Never throws for bad links, pages or LLM trouble; answers within ADD_LINK_BUDGET_MS. */
export async function addByLink(
  deps: AddLinkDeps,
  /** The signed-in user's store (their JWT): un-dismissing goes through RLS. */
  mine: UserStore,
  raw: string,
  onStage: (stage: LinkStage) => void = () => undefined,
  budgetMs = ADD_LINK_BUDGET_MS,
): Promise<AddLinkResult> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<AddLinkResult>((resolve) => {
    timer = setTimeout(() => {
      resolve(fail("timeout"));
    }, budgetMs);
  });
  // One add at a time per user (per instance), so parallel pastes can't all pass the daily cap.
  const previous = running.get(mine.userId) ?? Promise.resolve();
  const work = previous.then(() => addByLinkUnbounded(deps, mine, raw, onStage));
  const settled = work.catch(() => undefined);
  running.set(mine.userId, settled);
  void settled.then(() => {
    if (running.get(mine.userId) === settled) running.delete(mine.userId);
  });
  try {
    return await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

const running = new Map<string, Promise<unknown>>();
