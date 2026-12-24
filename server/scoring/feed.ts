import { homeById } from "../../src/shared/cities.js";
import type { Profile } from "../../src/shared/profile.js";
import type { PosterTitle, ScoreParts, ScoringState } from "../../src/shared/api.js";
import type { LocationTier } from "../pipeline/types.js";
import type { PublicEvent, UserEventStatus, UserScore } from "../store/store.js";
import { inWindow, isClosingSoon, tierFor } from "./match.js";
import { eventHash } from "./prompt.js";
import {
  byHeuristic,
  candidatesFor,
  CRON_CANDIDATES,
  toCandidate,
  TOP_CANDIDATES,
  type Candidate,
} from "./score-user.js";

/** How long a Quick match (LLM down or over budget) waits before the client retries scoring. */
export const QUICK_MATCH_RETRY_MS = 15 * 60_000;

export type FeedView = "all" | "saved" | "going" | "dismissed";
export type FeedFormat = "online" | "local" | "travel";

export interface FeedQuery {
  view: FeedView;
  /** Minimum score ("8+ only" sends 8). */
  min: number;
  /** Only opportunities with an application deadline in the next 14 days. */
  closingSoon?: boolean;
  /** Types to keep; empty keeps every type. */
  types: readonly string[];
  format: FeedFormat | null;
}

export interface FeedItem {
  event: PublicEvent;
  tier: LocationTier;
  score: number;
  /** "Why it fits you"; null for a Quick match. */
  reason: string | null;
  /** The four rubric parts and eligibility; null for a Quick match or legacy score. */
  parts: ScoreParts | null;
  /** llm: scored for the current profile. quick: heuristic (not scored yet, or the LLM fell back). */
  source: "llm" | "quick";
  status: UserEventStatus | null;
}

export interface Feed {
  items: FeedItem[];
  /** Top candidates still lack an LLM score for this profile: the client fires POST /score. */
  scoringPending: boolean;
  /** Why scores are what they are, so the UI can explain pending/capped/fallback states clearly. */
  scoringState: ScoringState;
  /** Matching candidates in this view still waiting for an AI score (never shown as fake scores). */
  unscoredCount: number;
  /** Of those, the ones the nightly run will score: it reaches only the top CRON_CANDIDATES. */
  tonightCount: number;
  /** While the first scoring runs: the candidates being checked, best guess first (the poster). */
  preview: PosterTitle[];
}

/** How many candidate titles the scoring poster bills while it waits. */
export const PREVIEW_TITLES = 18;

/**
 * Nearby is the home city; Travel is anywhere further. For a country-level home ("Elsewhere in
 * Greece") there is no city to be local in, so Nearby means in that country and Travel abroad.
 */
export function matchesFormat(
  tier: LocationTier,
  format: FeedFormat | null,
  countrywide = false,
): boolean {
  if (format === null) return true;
  if (format === "online") return tier === "online";
  if (format === "local") return countrywide ? tier === "country" : tier === "local";
  return countrywide ? tier === "abroad" : tier === "country" || tier === "abroad";
}

/** Tie-break order for equal scores: nearby (the home city, or the country for a countrywide home), online, further. */
export function placeOrder(tier: LocationTier, countrywide: boolean): number {
  if (matchesFormat(tier, "local", countrywide)) return 0;
  return tier === "online" ? 1 : 2;
}

/** The personalized feed (SPEC "Personalized feed"): no I/O, so it is unit-tested directly. */
export function buildFeed(
  profile: Profile,
  events: readonly PublicEvent[],
  statuses: ReadonlyMap<number, UserEventStatus>,
  scores: readonly UserScore[],
  now: Date,
  query: FeedQuery,
  addedByMe: ReadonlySet<number> = new Set(),
  /** True when the user has already reached today's interactive AI scoring limit. */
  capped = false,
  /** Private events discovered via watched sources: visible to watchers, filtered normally. */
  fromWatchedSources: ReadonlySet<number> = new Set(),
): Feed {
  const fresh = new Map(
    scores
      .filter((score) => score.model === "haiku" && score.profileHash === profile.profileHash)
      .map((score) => [score.eventId, score]),
  );
  const candidates = candidatesFor(profile, events, statuses, now, addedByMe, fromWatchedSources);
  // Pending: a top candidate was never scored for this profile, or only got a Quick match a while
  // ago (the quiet retry), or its AI score was made from facts that changed since (it stays shown
  // until the new one lands). A recent attempt waits for the next visit or the cron.
  const tried = new Map(
    scores
      .filter((score) => score.profileHash === profile.profileHash)
      .map((score) => [score.eventId, score]),
  );
  const topCandidates = candidates.slice(0, TOP_CANDIDATES);
  const retryBefore = now.getTime() - QUICK_MATCH_RETRY_MS;
  const needsRetry = topCandidates.some((candidate) => {
    const score = tried.get(candidate.event.id);
    if (score === undefined) return true;
    if (Date.parse(score.scoredAt) >= retryBefore) return false;
    return score.model === "heuristic" || score.eventHash !== eventHash(candidate.event);
  });
  const hasQuickTop = topCandidates.some((candidate) => !fresh.has(candidate.event.id));
  const scoringPending = needsRetry && !capped;
  const scoringState: ScoringState = scoringPending
    ? "pending"
    : hasQuickTop
      ? capped
        ? "capped"
        : "fallback"
      : "ready";

  let pool: Candidate[];
  if (query.view === "dismissed") {
    pool = events
      .filter(
        (event) =>
          statuses.get(event.id) === "dismissed" &&
          inWindow(event, now) &&
          (event.origin !== "link" || addedByMe.has(event.id) || fromWatchedSources.has(event.id)),
      )
      .map((event) => {
        const tier = tierFor(event, profile.cityId);
        return toCandidate(event, profile, tier, now);
      })
      .sort(byHeuristic);
  } else {
    pool =
      query.view === "all"
        ? candidates
        : candidates.filter((candidate) => statuses.get(candidate.event.id) === query.view);
  }

  // A cancelled or full event stays in personal plans, outside scoring and discovery.
  if (query.view === "going" || query.view === "saved") {
    for (const event of events) {
      if (
        event.origin === "scout" &&
        (event.registration === "cancelled" || event.registration === "sold-out") &&
        statuses.get(event.id) === query.view &&
        event.status === "ready" &&
        inWindow(event, now)
      ) {
        pool.push(toCandidate(event, profile, tierFor(event, profile.cityId), now));
      }
    }
  }

  const countrywide = profile.cityId !== null && homeById(profile.cityId)?.countrywide === true;
  const matching = pool.filter(
    (candidate) =>
      (query.types.length === 0 || query.types.includes(candidate.event.type)) &&
      matchesFormat(candidate.tier, query.format, countrywide) &&
      (query.closingSoon !== true || isClosingSoon(candidate.event, now)),
  );
  let unscoredCount = 0;
  let tonightCount = 0;
  const cronReach = new Set(candidates.slice(0, CRON_CANDIDATES).map(({ event }) => event.id));
  const items: FeedItem[] = [];
  const preview: PosterTitle[] = [];
  for (const candidate of matching) {
    const score = fresh.get(candidate.event.id);
    const isLink = addedByMe.has(candidate.event.id);
    if (score === undefined) {
      unscoredCount++;
      if (cronReach.has(candidate.event.id)) tonightCount++;
      if (query.view === "all" && scoringPending && preview.length < PREVIEW_TITLES)
        preview.push({
          id: candidate.event.id,
          type: candidate.event.type,
          title: candidate.event.title,
        });
      // In "For you", never display fake heuristic numbers: wait for real AI scores (keep newly
      // added links visible as pending so users never lose a link they just pasted).
      if (query.view === "all" && !isLink) continue;
    } else if (
      query.view === "all" &&
      score.parts?.eligible === false &&
      !isLink &&
      // Only a requirement the event states (verified) hides it: an "ineligible" judged from
      // anything else stays visible as a 0 with its reason, so a model mistake can't hide it.
      candidate.event.eligibility !== null
    ) {
      // Ineligible scouted events (e.g. outside user's age range) stay out of "For you".
      continue;
    }
    const item: FeedItem = {
      event: candidate.event,
      tier: candidate.tier,
      score: score?.score ?? candidate.heuristic,
      reason: score?.reason ?? null,
      parts: score?.parts ?? null,
      source: score === undefined ? "quick" : "llm",
      status: statuses.get(candidate.event.id) ?? null,
    };
    if (item.source === "llm" ? item.score >= query.min : query.min === 0) items.push(item);
  }
  // AI-scored items first; when "Closing soon" is active, soonest deadline comes first.
  items.sort((a, b) => {
    if (query.closingSoon === true) {
      const aDeadline = a.event.applyDeadline ?? "9999";
      const bDeadline = b.event.applyDeadline ?? "9999";
      if (aDeadline !== bDeadline) return aDeadline < bDeadline ? -1 : 1;
    }
    if (a.source !== b.source) return a.source === "llm" ? -1 : 1;
    if (a.score !== b.score) return b.score - a.score;
    // Equal scores: nearby first, then online, then further away. Nearby supply is scarce next to
    // hundreds of online programmes, and a nearby 8 is the one a person can actually walk into.
    return placeOrder(a.tier, countrywide) - placeOrder(b.tier, countrywide);
  });
  return { items, scoringPending, scoringState, unscoredCount, tonightCount, preview };
}
