import { TOP_CANDIDATES } from "../../src/shared/api.js";
import { homeById } from "../../src/shared/cities.js";
import type { Profile } from "../../src/shared/profile.js";
import { monthStart } from "../pipeline/enrich.js";
import {
  HAIKU,
  costUsd,
  LlmError,
  worstCaseCostUsd,
  type LlmClient,
  type LlmEffort,
  type LlmUsage,
} from "../pipeline/llm.js";
import type { LocationTier } from "../pipeline/types.js";
import type { PublicEvent, Store, UserEventStatus, UserScore } from "../store/store.js";
import { heuristicScore, inWindow, isCandidate, preRank, tierFor } from "./match.js";
import {
  eventCard,
  eventHash,
  isFreshScore,
  SCORING_SYSTEM,
  scoreOutputSchema,
  scoringPrompt,
  scoringUrl,
  validateScores,
  MAX_TASTE_ITEMS,
  type Taste,
  type ValidScore,
} from "./prompt.js";

/** Medium batches: fast, cheap (< $0.02 per 100 events) and small enough for focused rubric scoring. */
export const BATCH_SIZE = 20;
/** POST /score scores the top 50 unscored or stale candidates in 3 batches (20, 20, 10). */
export { TOP_CANDIDATES };
/** 500 interactive event scores/day per user (25 calls × 20); cron runs are counted separately. */
export const DAILY_SCORE_CALLS = 25;
/** Medium effort gives consistent rubric scores in half the latency and cost of high effort. */
const MAX_TOKENS = 8_000;
const SCORING_EFFORT: LlmEffort = "medium";
const LINK_SCORING_EFFORT: LlmEffort = "medium";

/** What the person saved, marked Going or dismissed, among the events we still have. */
export function tasteFrom(
  events: readonly PublicEvent[],
  statuses: ReadonlyMap<number, UserEventStatus>,
): Taste {
  const byId = new Map(events.map((event) => [event.id, event]));
  const taste: Taste = { liked: [], passedOn: [] };
  for (const [eventId, status] of statuses) {
    const event = byId.get(eventId);
    if (event === undefined) continue;
    const list = status === "dismissed" || status === "hidden" ? taste.passedOn : taste.liked;
    if (list.length < MAX_TASTE_ITEMS)
      list.push({ title: event.title, type: event.type, tags: event.tags });
  }
  return taste;
}

export interface ScoringDeps {
  store: Store;
  llm: LlmClient;
  now: () => Date;
  monthlyBudgetUsd: number;
}

/** Inside a 60 s Vercel function, POST /score stops after this and keeps what it has. */
export const SCORE_TIME_BUDGET_MS = 50_000;
/** Scoring the one event added by link, after its extraction, inside ADD_LINK_BUDGET_MS. */
export const LINK_SCORE_TIME_BUDGET_MS = 15_000;
/** The retry pass for dropped ids runs only with at least this much of the time budget left. */
const RETRY_MIN_MS = 15_000;

export interface ScoringOptions {
  /** Wall-clock budget for the whole run (API callers); the cron has none. */
  timeBudgetMs?: number;
  /** Non-null for scheduled/cron runs: excluded from the user's interactive daily cap. */
  runId?: number | null;
}

export interface ScoreResult {
  /** not_onboarded: no profile yet. fresh: nothing left to score for this profile (a no-op). */
  status: "scored" | "fresh" | "not_onboarded";
  llmScored: number;
  heuristic: number;
  /** Why scoring fell back to the heuristic, when it did (budget, cap, LLM error). */
  notes: string[];
  /** True when the user's daily interactive cap prevented LLM calls. */
  capped?: boolean;
}

export interface Candidate {
  event: PublicEvent;
  tier: LocationTier;
  /** The 0–7 "Quick match" shown when the LLM didn't score it. */
  heuristic: number;
  /** Uncapped pre-rank: which candidates get AI-scored first. */
  rank: number;
}

export function toCandidate(
  event: PublicEvent,
  profile: Pick<Profile, "interests" | "formats">,
  tier: LocationTier,
  now: Date,
): Candidate {
  const rank = preRank(event, profile, tier, now);
  return { event, tier, heuristic: heuristicScore(event, profile, tier, now), rank };
}

/** Sort order for unscored events: pre-rank, then soonest, then oldest id. */
export function byHeuristic(a: Candidate, b: Candidate): number {
  if (a.rank !== b.rank) return b.rank - a.rank;
  const aStart = a.event.startsAt ?? "9999";
  const bStart = b.event.startsAt ?? "9999";
  if (aStart !== bStart) return aStart < bStart ? -1 : 1;
  return a.event.id - b.event.id;
}

/** Events this user may see, with tier and heuristic score (no I/O). */
export function candidatesFor(
  profile: Profile,
  events: readonly PublicEvent[],
  statuses: ReadonlyMap<number, string>,
  now: Date,
  /** Events the user explicitly pasted by link: bypass format/travel filters and show "Added by you". */
  addedByMe: ReadonlySet<number> = new Set(),
  /** Private events discovered via the user's watched sources: visible only to watchers, filtered normally. */
  fromWatchedSources: ReadonlySet<number> = new Set(),
): Candidate[] {
  const candidates: Candidate[] = [];
  for (const event of events) {
    if (event.registration === "sold-out" || event.registration === "cancelled") continue;
    const tier = tierFor(event, profile.cityId);
    const rawStatus = statuses.get(event.id);
    const status = rawStatus === "dismissed" || rawStatus === "hidden" ? rawStatus : undefined;
    // A private link/custom-source event is visible only to users linked to it.
    if (event.origin === "link" && !addedByMe.has(event.id) && !fromWatchedSources.has(event.id)) {
      continue;
    }
    const visible = addedByMe.has(event.id)
      ? status === undefined && event.status === "ready" && inWindow(event, now)
      : isCandidate(event, profile, tier, status, now);
    if (!visible) continue;
    candidates.push(toCandidate(event, profile, tier, now));
  }
  // Events the user pasted themselves always rank ahead of the heuristic cut so they get AI-scored
  // first; the rest share the cut fairly between the formats the user chose.
  const links = candidates.filter((candidate) => addedByMe.has(candidate.event.id));
  const rest = candidates.filter((candidate) => !addedByMe.has(candidate.event.id));
  const countrywide = profile.cityId !== null && homeById(profile.cityId)?.countrywide === true;
  return [...links.sort(byHeuristic), ...shareByFormat(rest, countrywide)];
}

type FormatBucket = "online" | "nearby" | "further";

/** Which feed format an event answers (the feed's Online / Nearby / Travel split). */
function bucketOf(tier: LocationTier, countrywide: boolean): FormatBucket {
  if (tier === "online") return "online";
  if (tier === "local" || (countrywide && tier === "country")) return "nearby";
  return "further";
}

/**
 * Orders candidates by pre-rank while giving every format present (online, nearby, further away)
 * a guaranteed share of every prefix: with B formats, each holds at least floor(k / (B + 1)) of
 * the first k places (a third each with two, a quarter each with three) while it has candidates
 * left. Scoring only ever reaches a prefix (the top 50 now, the top 100 tonight), so without this
 * a flood of strong online programmes could keep every nearby event from being scored, and
 * unscored events never show in For you. Open places go to the best pre-rank; a format's place
 * is taken early only when waiting longer would make some share impossible to keep (earliest
 * deadline first, which never misses a share because they never ask for more than B/(B+1)).
 */
export function shareByFormat(candidates: readonly Candidate[], countrywide: boolean): Candidate[] {
  const queues = new Map<FormatBucket, Candidate[]>();
  for (const candidate of [...candidates].sort(byHeuristic)) {
    const bucket = bucketOf(candidate.tier, countrywide);
    const queue = queues.get(bucket);
    if (queue === undefined) queues.set(bucket, [candidate]);
    else queue.push(candidate);
  }
  if (queues.size <= 1) return [...queues.values()].flat();
  const period = queues.size + 1;
  const taken = new Map<FormatBucket, number>();
  // Places this format is still owed within the first `place` places.
  const owed = (bucket: FormatBucket, queue: readonly Candidate[], place: number): number =>
    Math.max(0, Math.min(Math.floor(place / period), queue.length) - (taken.get(bucket) ?? 0));
  const ordered: Candidate[] = [];
  for (let place = 1; place <= candidates.length; place++) {
    // Forced when, for some horizon, the places left up to it are exactly what is owed by then.
    // A deadline more than `period` squared ahead can't be binding yet (shares leave slack).
    let forced = false;
    for (let horizon = place; horizon < place + period * period && !forced; horizon++) {
      let due = 0;
      for (const [bucket, queue] of queues) due += owed(bucket, queue, horizon);
      forced = due >= horizon - place + 1;
    }
    let pick: FormatBucket | undefined;
    let pickKey: [number, Candidate] | undefined;
    for (const [bucket, queue] of queues) {
      const head = queue[taken.get(bucket) ?? 0];
      if (head === undefined) continue;
      // Forced: earliest deadline among the formats owed a place; then better pre-rank.
      const deadline = forced
        ? owed(bucket, queue, Number.MAX_SAFE_INTEGER) > 0
          ? ((taken.get(bucket) ?? 0) + 1) * period
          : Infinity
        : 0;
      if (
        pickKey === undefined ||
        deadline < pickKey[0] ||
        (deadline === pickKey[0] && byHeuristic(head, pickKey[1]) < 0)
      ) {
        pick = bucket;
        pickKey = [deadline, head];
      }
    }
    if (pick === undefined || pickKey === undefined) break;
    ordered.push(pickKey[1]);
    taken.set(pick, (taken.get(pick) ?? 0) + 1);
  }
  return ordered;
}

export function startOfUtcDay(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

/** The cron looks deeper than the onboarding call (SPEC: lower-ranked events are scored by cron). */
export const CRON_CANDIDATES = 100;

/** One scoring run per user per process: a parallel POST /score waits for it instead of paying twice. */
const inFlight = new Map<string, Promise<ScoreResult>>();

/**
 * LLM-scores the user's top `limit` candidates that lack a fresh LLM score for their current
 * profile (SPEC "Per-user scoring"): batches of 25 in parallel, dropped ids retried once, and the
 * heuristic ("Quick match") for whatever the LLM didn't score. Idempotent: with every top
 * candidate fresh it does nothing.
 */
export function scoreUser(
  deps: ScoringDeps,
  userId: string,
  limit = TOP_CANDIDATES,
  options: ScoringOptions = {},
): Promise<ScoreResult> {
  const running = inFlight.get(userId);
  if (running !== undefined) return running;
  const run = scoreUserOnce(deps, userId, limit, options).finally(() => {
    inFlight.delete(userId);
  });
  inFlight.set(userId, run);
  return run;
}

async function scoreUserOnce(
  deps: ScoringDeps,
  userId: string,
  limit: number,
  options: ScoringOptions,
): Promise<ScoreResult> {
  const { store } = deps;
  const now = deps.now();
  const profile = await store.getProfile(userId);
  if (profile === null) return { status: "not_onboarded", llmScored: 0, heuristic: 0, notes: [] };

  const [events, statuses, existing, links, sourceLinks] = await Promise.all([
    store.readyEvents(now),
    store.statusesFor(userId),
    store.scoresFor(userId),
    store.linkEventIdsFor(userId),
    store.sourceEventIdsFor(userId),
  ]);
  const mine = new Map(
    existing
      .filter((score) => score.profileHash === profile.profileHash)
      .map((score) => [score.eventId, score]),
  );
  // Only the top `limit`: a weak event the LLM keeps dropping must not pull in deeper ones.
  // Stale scores (the event's facts changed since) are scored again.
  const todo = candidatesFor(profile, events, statuses, now, links, sourceLinks)
    .slice(0, limit)
    .filter(
      (candidate) =>
        !isFreshScore(mine.get(candidate.event.id), profile.profileHash, candidate.event),
    );
  if (todo.length === 0) return { status: "fresh", llmScored: 0, heuristic: 0, notes: [] };
  return scoreCandidates(deps, userId, profile, todo, {
    taste: tasteFrom(events, statuses),
    effort: SCORING_EFFORT,
    ...options,
  });
}

/**
 * Scores one event the user just added by link (SPEC "When it runs: Add-by-link"), even if the
 * hard pre-filters would hide it from them. A no-op when it already has a fresh LLM score.
 */
export async function scoreLinkEvent(
  deps: ScoringDeps,
  userId: string,
  event: PublicEvent,
): Promise<ScoreResult> {
  const profile = await deps.store.getProfile(userId);
  if (profile === null) return { status: "not_onboarded", llmScored: 0, heuristic: 0, notes: [] };
  const existing = await deps.store.scoresFor(userId);
  const fresh = existing.some(
    (score) => score.eventId === event.id && isFreshScore(score, profile.profileHash, event),
  );
  if (fresh) return { status: "fresh", llmScored: 0, heuristic: 0, notes: [] };
  const tier = tierFor(event, profile.cityId);
  const candidate = toCandidate(event, profile, tier, deps.now());
  const [events, statuses] = await Promise.all([
    deps.store.readyEvents(deps.now()),
    deps.store.statusesFor(userId),
  ]);
  return scoreCandidates(deps, userId, profile, [candidate], {
    taste: tasteFrom(events, statuses),
    effort: LINK_SCORING_EFFORT,
    timeBudgetMs: LINK_SCORE_TIME_BUDGET_MS,
  });
}

/** LLM-scores these candidates in batches, with the heuristic for any the LLM didn't score. */
async function scoreCandidates(
  deps: ScoringDeps,
  userId: string,
  profile: Profile,
  todo: readonly Candidate[],
  run: ScoringOptions & { taste: Taste; effort: LlmEffort },
): Promise<ScoreResult> {
  const { store } = deps;
  const { taste, effort } = run;
  const now = deps.now();
  // Real time, not deps.now(): the replay clock is frozen.
  const startedAt = Date.now();
  const remainingMs = (): number =>
    run.timeBudgetMs === undefined ? Infinity : run.timeBudgetMs - (Date.now() - startedAt);
  const notes: string[] = [];
  const note = (text: string): void => {
    if (!notes.includes(text)) notes.push(text);
  };
  // Budget: reserve each call's worst case atomically in the database before it starts, so
  // parallel batches and concurrent serverless invocations can't pass the same cap check.
  // Cron runs (runId != null) are bounded by CRON_CANDIDATES and the monthly budget, not the user's
  // interactive daily cap, so scheduled or version-bump re-scores never lock a user out of editing.
  const isCron = run.runId !== undefined && run.runId !== null;

  const scoreBatch = async (batch: readonly Candidate[]): Promise<Map<number, ValidScore>> => {
    const cards = batch.map((candidate) =>
      eventCard(candidate.event, candidate.tier, now, profile.cityId),
    );
    const prompt = scoringPrompt(profile, cards, taste);
    const worst = worstCaseCostUsd(HAIKU, SCORING_SYSTEM.length + prompt.length, MAX_TOKENS);
    const ids = batch.map((candidate) => candidate.event.id);
    const url = scoringUrl(profile.profileHash, ids);
    const reservation = await store.reserveLlmCall(
      {
        runId: run.runId ?? null,
        userId,
        purpose: "score",
        url,
        model: HAIKU,
        costUsd: worst,
        at: deps.now(),
      },
      {
        ...(isCron
          ? {}
          : {
              daily: {
                since: startOfUtcDay(now),
                limit: DAILY_SCORE_CALLS,
                interactiveOnly: true,
              },
            }),
        monthly: { since: monthStart(now), budgetUsd: deps.monthlyBudgetUsd },
      },
    );
    if (!reservation.ok) {
      note(
        reservation.reason === "daily_cap"
          ? "daily scoring cap reached"
          : "LLM monthly budget reached",
      );
      return new Map();
    }
    let outcome = "ok";
    let usage: LlmUsage = { inputTokens: 0, outputTokens: 0 };
    let cost: number | null = null;
    let valid = new Map<number, ValidScore>();
    try {
      const response = await deps.llm.complete({
        model: HAIKU,
        url,
        system: SCORING_SYSTEM,
        prompt,
        schema: scoreOutputSchema,
        maxTokens: MAX_TOKENS,
        effort,
        ...(Number.isFinite(remainingMs()) ? { deadlineMs: Math.max(1, remainingMs()) } : {}),
      });
      usage = response.usage;
      const hasHomeCity = profile.cityId !== null;
      const willingToTravel = profile.formats.includes("travel");
      const cardsById = new Map(
        cards.map((card) => [
          card.id,
          {
            ...card,
            hasHomeCity,
            willingToTravel,
          },
        ]),
      );
      valid = validateScores(response.text, new Set(ids), cardsById);
      if (response.text === null) outcome = response.stopReason ?? "no_output";
      else if (valid.size < ids.length)
        outcome = `partial ${String(valid.size)}/${String(ids.length)}`;
    } catch (error) {
      outcome = error instanceof LlmError && error.timedOut ? "timeout" : "error";
      // A timed-out call may still be billed: count its worst case against the cap.
      if (error instanceof LlmError && error.timedOut) cost = worst;
      note(error instanceof LlmError ? `LLM unavailable (${error.failure})` : "LLM call failed");
      console.error("scoring:", error instanceof Error ? error.message : String(error));
    }
    try {
      await store.settleLlmCall(
        reservation.id,
        outcome,
        { inputTokens: usage.inputTokens, outputTokens: usage.outputTokens },
        cost ?? costUsd(HAIKU, usage),
      );
    } catch (error) {
      console.error("scoring: cost log failed:", error instanceof Error ? error.message : error);
    }
    return valid;
  };

  const chunks = (list: readonly Candidate[]): Candidate[][] => {
    const out: Candidate[][] = [];
    for (let index = 0; index < list.length; index += BATCH_SIZE)
      out.push(list.slice(index, index + BATCH_SIZE));
    return out;
  };

  const scored = new Map<number, ValidScore>();
  const merge = (results: Map<number, ValidScore>[]): void => {
    for (const result of results) for (const [id, value] of result) scored.set(id, value);
  };
  merge(await Promise.all(chunks(todo).map(scoreBatch)));
  // Ids a successful call skipped or got wrong are retried once; failed calls aren't retried here.
  const dropped = todo.filter((candidate) => !scored.has(candidate.event.id));
  if (
    dropped.length > 0 &&
    dropped.length < todo.length &&
    notes.length === 0 &&
    remainingMs() >= RETRY_MIN_MS
  ) {
    merge(await Promise.all(chunks(dropped).map(scoreBatch)));
  }

  const scoredAt = deps.now().toISOString();
  const rows: UserScore[] = todo.map((candidate) => {
    const llm = scored.get(candidate.event.id);
    return llm === undefined
      ? {
          eventId: candidate.event.id,
          score: candidate.heuristic,
          reason: null,
          parts: null,
          model: "heuristic",
          profileHash: profile.profileHash,
          eventHash: eventHash(candidate.event),
          scoredAt,
        }
      : {
          eventId: candidate.event.id,
          score: llm.score,
          reason: llm.reason,
          parts: llm.parts,
          model: "haiku",
          profileHash: profile.profileHash,
          eventHash: eventHash(candidate.event),
          scoredAt,
        };
  });
  // Never downgrade an LLM score to heuristic (another instance may have scored it meanwhile, or
  // this was a stale score the LLM didn't redo). A stale one keeps its score and reason but takes
  // this attempt's time, so the feed waits QUICK_MATCH_RETRY_MS before asking again.
  const llmNow = new Map(
    (await store.scoresFor(userId))
      .filter((score) => score.model === "haiku" && score.profileHash === profile.profileHash)
      .map((score) => [score.eventId, score]),
  );
  await store.saveScores(
    userId,
    rows.flatMap((row) => {
      if (row.model === "haiku") return [row];
      const kept = llmNow.get(row.eventId);
      if (kept === undefined) return [row];
      return kept.eventHash === row.eventHash ? [] : [{ ...kept, scoredAt }];
    }),
  );
  const capped = notes.includes("daily scoring cap reached");
  if (notes.length > 0) console.warn(`scoring ${userId}: ${notes.join("; ")}`);
  return {
    status: "scored",
    llmScored: scored.size,
    heuristic: rows.length - scored.size,
    notes,
    ...(capped ? { capped: true } : {}),
  };
}

/**
 * Cron step after each scout run: every onboarded user's top unscored candidates (new events
 * mostly), one user at a time so a big user base never bursts the rate limits.
 */
export async function scoreAllUsers(
  deps: ScoringDeps,
  /** Stop starting new users after this (cron job time limit); the rest are scored next run. */
  timeBudgetMs = Infinity,
  /** The scout run id, so cron calls don't count against users' daily interactive caps. */
  runId: number | null = null,
): Promise<{
  users: number;
  failed: number;
  llmScored: number;
  heuristic: number;
  notes: string[];
}> {
  const totals = { users: 0, failed: 0, llmScored: 0, heuristic: 0, notes: [] as string[] };
  const startedAt = Date.now();
  for (const userId of await deps.store.onboardedUserIds()) {
    if (Date.now() - startedAt >= timeBudgetMs) {
      totals.notes.push(
        "time budget reached: other users are scored next run or on their next visit",
      );
      break;
    }
    let result: ScoreResult;
    try {
      result = await scoreUser(deps, userId, CRON_CANDIDATES, { runId });
    } catch (error) {
      // One user's bad row or a transient error must not stop everyone else's scoring.
      totals.failed++;
      console.error(`scoring ${userId} failed:`, error instanceof Error ? error.message : error);
      continue;
    }
    totals.users++;
    totals.llmScored += result.llmScored;
    totals.heuristic += result.heuristic;
    for (const note of result.notes) if (!totals.notes.includes(note)) totals.notes.push(note);
  }
  return totals;
}
