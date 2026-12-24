/**
 * JSON shapes of the /api endpoints, shared by the SPA and the server (types only, no imports).
 */

export type Tier = "online" | "local" | "country" | "abroad";
export type UserEventStatus = "saved" | "going" | "dismissed" | "hidden";

/**
 * The four rubric parts behind an LLM score (fit 0–3, payoff 0–3, handsOn 0–2, logistics 0–2)
 * plus the hard eligibility gate (`eligible: false` forces score 0).
 */
export interface ScoreParts {
  fit: number;
  payoff: number;
  handsOn: number;
  logistics: number;
  eligible: boolean;
}

export type ScoringState = "ready" | "pending" | "capped" | "fallback";

export interface MeResponse {
  user: { id: string; email: string | null; name: string | null };
  /** Null until onboarding is saved. */
  profile: {
    displayName: string;
    age: number | null;
    cityId: string | null;
    stage: "high_school" | "undergrad" | "grad" | "early_career" | null;
    opportunityTypes: (
      | "hackathon"
      | "conference"
      | "competition"
      | "meetup"
      | "workshop"
      | "fellowship"
      | "summer_school"
      | "scholarship"
      | "internship"
      | "erasmus"
    )[];
    formats: ("local" | "online" | "travel")[];
    interests: string[];
    goals: string;
    socialUrl: string | null;
    showGoing: boolean;
    digestFrequency: "off" | "daily" | "weekly";
    profileHash: string;
    onboardedAt: string;
  } | null;
  /** True when the user has used today's interactive AI re-scoring allowance. */
  scoringCapped?: boolean;
}

export const registrationLabels = {
  "sold-out": "Sold out",
  cancelled: "Cancelled",
  waitlist: "Waitlist only",
};
export interface FeedEvent {
  registration?: keyof typeof registrationLabels;
  id: number;
  title: string;
  type: string;
  organiser: string | null;
  url: string;
  registerUrl: string | null;
  /** UTC ISO; show in `timezone`. */
  startsAt: string | null;
  endsAt: string | null;
  timezone: string;
  locationText: string;
  city: string | null;
  country: string | null;
  isOnline: boolean;
  accessType: "open" | "application" | "invite" | null;
  applyDeadline: string | null;
  resultsDate: string | null;
  cost: string | null;
  travelSupport: string | null;
  prizes: string | null;
  eligibility: string | null;
  selectivity: string | null;
  summary: string | null;
  tags: string[];
  unverifiedFields: string[];
  tier: Tier;
  score: number;
  /** "Why it fits you"; null for a Quick match. */
  reason: string | null;
  /** The five 0–2 rubric parts; null for Quick matches or scores recorded before parts were stored. */
  scoreParts: ScoreParts | null;
  /** llm: scored for the current profile; quick: heuristic until (or instead of) an LLM score. */
  scoreSource: "llm" | "quick";
  status: UserEventStatus | null;
  /** This user added it by link ("Added by you"). */
  addedByMe: boolean;
  /** "N going": opted-in goers only. */
  goingCount: number;
}

/** POST /score scores this many top unscored or stale candidates; the nightly run scores the rest. */
export const TOP_CANDIDATES = 50;

export interface FeedResponse {
  events: FeedEvent[];
  /** Fire POST /api/score in the background, then refetch. */
  scoringPending: boolean;
  /** Why scores are what they are: ready (LLM), pending (scoring now), capped (daily limit), or fallback (LLM busy/budget). */
  scoringState: ScoringState;
  /** Ready candidates for this view still waiting for an AI score (e.g. beyond the initial TOP_CANDIDATES). */
  unscoredCount: number;
  /** Of those, the ones the nightly run will score (it reaches each user's top 100 candidates). */
  tonightCount: number;
  /** While the first scoring runs: up to 18 candidates being checked, best guess first. */
  preview: PosterTitle[];
}

/** A candidate shown on the scoring deck; its type and id draw its cover. */
export interface PosterTitle {
  id: number;
  type: string;
  title: string;
}

export interface EventStatusResponse {
  eventId: number;
  status: UserEventStatus | null;
}

export interface ClearDismissedResponse {
  cleared: number;
}

export interface ScoreResponse {
  status: "scored" | "fresh" | "not_onboarded";
  llmScored: number;
  heuristic: number;
  /** True when the user's daily interactive scoring limit stopped this call. */
  capped?: boolean;
}

/**
 * POST /api/digest/send-now. sent: emailed. logged: kept back while mail is owner-only. empty: no
 * new 8+ matches since the last digest. failed: the mail provider refused (try again later).
 */
export interface DigestResponse {
  status: "sent" | "logged" | "empty" | "failed" | "no_email" | "not_onboarded";
  /** Events in the digest. */
  count: number;
}

export interface Goer {
  displayName: string;
  socialUrl: string | null;
}

export interface GoersResponse {
  goers: Goer[];
}

export type AddLinkStage = "fetching" | "reading" | "scoring";

/**
 * POST /api/events/from-url answers with newline-delimited JSON: stage lines while it works, then
 * one result line.
 */
export type AddLinkLine =
  | { type: "stage"; stage: AddLinkStage }
  | { type: "result"; ok: true; eventId: number; already: boolean }
  | { type: "result"; ok: false; error: string; message: string };

export interface ApiError {
  error: string;
  message?: string;
  /** Field-level messages for form errors. */
  fields?: Record<string, string>;
}

export type CustomSourceKind = "rss" | "ics" | "luma" | "page";

export interface WatchedSource {
  id: number;
  url: string;
  kind: CustomSourceKind;
  title: string;
  lastCheckedAt: string | null;
  pausedAt: string | null;
  addedAt: string;
}

export interface GlobalSourceSummary {
  name: string;
  kind: string;
  cadence: "daily" | "weekly";
  /** Curated city id when this source is a city-specific default (e.g. "athens"). */
  cityId?: string;
}

export interface SourcesResponse {
  watched: WatchedSource[];
  limit: number;
  globalSources: GlobalSourceSummary[];
}

export type AddSourceResponse =
  | { ok: true; source: WatchedSource; already: boolean }
  | { ok: false; error: string; message: string; retryable?: boolean };

export interface RemoveSourceResponse {
  removed: boolean;
}
