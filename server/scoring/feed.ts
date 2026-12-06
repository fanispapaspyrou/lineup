import type { Profile } from "../../src/shared/profile.js";
import type { ScoreParts, ScoringState } from "../../src/shared/api.js";
import type { LocationTier } from "../pipeline/types.js";
import type { PublicEvent, UserEventStatus, UserScore } from "../store/store.js";
import { heuristicScore, inWindow, tierFor } from "./match.js";
import { byHeuristic, candidatesFor, TOP_CANDIDATES, type Candidate } from "./score-user.js";

/** How long a Quick match (LLM down or over budget) waits before the client retries scoring. */
export const QUICK_MATCH_RETRY_MS = 15 * 60_000;

export type FeedView = "all" | "saved" | "going" | "dismissed";
export type FeedFormat = "online" | "local" | "travel";

export interface FeedQuery {
  view: FeedView;
  /** Minimum score ("8+ only" sends 8). */
  min: number;
  type: string | null;
  format: FeedFormat | null;
}

export interface FeedItem {
  event: PublicEvent;
  tier: LocationTier;
  score: number;
  /** "Why it fits you"; null for a Quick match. */
  reason: string | null;
  /** The five 0–2 rubric parts; null for a Quick match or legacy score. */
  parts: ScoreParts | null;
  /** llm: scored for the current profile. quick: heuristic (not scored yet, or the LLM fell back). */
  source: "llm" | "quick";
  status: UserEventStatus | null;
}

export interface Feed {
  items: FeedItem[];
  /** Top candidates still lack an LLM score for this profile: the client fires POST /score. */
  scoringPending: boolean;
  /** Why scores are what they are, so the UI can explain quick matches or caps clearly. */
  scoringState: ScoringState;
}

function matchesFormat(tier: LocationTier, format: FeedFormat | null): boolean {
  if (format === null) return true;
  if (format === "online") return tier === "online";
  if (format === "local") return tier === "local";
  return tier === "country" || tier === "abroad";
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
): Feed {
  const fresh = new Map(
    scores
      .filter((score) => score.model === "haiku" && score.profileHash === profile.profileHash)
      .map((score) => [score.eventId, score]),
  );
  const candidates = candidatesFor(profile, events, statuses, now, addedByMe);
  // Pending: a top candidate was never scored for this profile, or only got a Quick match a while
  // ago (the quiet retry). A recent Quick match waits for the next visit or the cron.
  const tried = new Map(
    scores
      .filter((score) => score.profileHash === profile.profileHash)
      .map((score) => [score.eventId, score]),
  );
  const topCandidates = candidates.slice(0, TOP_CANDIDATES);
  const retryBefore = now.getTime() - QUICK_MATCH_RETRY_MS;
  const needsRetry = topCandidates.some((candidate) => {
    const score = tried.get(candidate.event.id);
    return (
      score === undefined ||
      (score.model === "heuristic" && Date.parse(score.scoredAt) < retryBefore)
    );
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
          (event.origin !== "link" || addedByMe.has(event.id)),
      )
      .map((event) => {
        const tier = tierFor(event, profile.cityId);
        return { event, tier, heuristic: heuristicScore(event, profile, tier, now) };
      })
      .sort(byHeuristic);
  } else {
    pool =
      query.view === "all"
        ? candidates
        : candidates.filter((candidate) => statuses.get(candidate.event.id) === query.view);
  }

  const items = pool
    .filter(
      (candidate) =>
        (query.type === null || candidate.event.type === query.type) &&
        matchesFormat(candidate.tier, query.format),
    )
    .map((candidate): FeedItem => {
      const score = fresh.get(candidate.event.id);
      return {
        event: candidate.event,
        tier: candidate.tier,
        score: score?.score ?? candidate.heuristic,
        reason: score?.reason ?? null,
        parts: score?.parts ?? null,
        source: score === undefined ? "quick" : "llm",
        status: statuses.get(candidate.event.id) ?? null,
      };
    })
    .filter((item) => item.score >= query.min);
  // Candidates are already in heuristic order; a stable sort by score keeps it for ties.
  items.sort((a, b) => b.score - a.score);
  return { items, scoringPending, scoringState };
}
