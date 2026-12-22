import type {
  RegistrationUpdate,
  EventStatus,
  ExtractionUpdate,
  ScoutedEvent,
  StoredEvent,
} from "../pipeline/types.js";
import type { DigestFrequency, Profile, ProfileInput } from "../../src/shared/profile.js";
import type {
  CustomSourceKind,
  ScoreParts,
  UserEventStatus,
  WatchedSource,
} from "../../src/shared/api.js";

export type { CustomSourceKind, ScoreParts, UserEventStatus, WatchedSource };

/** A source adapter's failure streak after this run. */
export interface SourceHealth {
  consecutiveFailures: number;
  /** When the current streak started (null after a success). */
  failingSince: string | null;
}

export interface RunStats {
  itemsFetched: number;
  itemsNew: number;
  itemsLlm: number;
  costUsd: number;
  errors: string[];
}

/** A cached LLM extraction for one page URL (SPEC: extract once per URL, cached forever). */
export interface CachedExtraction {
  url: string;
  contentHash: string;
  model: string;
  rawJson: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  /** When it was saved; set by the store. */
  createdAt?: string;
}

export type LlmPurpose = "extract" | "escalate" | "score" | "source_check";

/** A globally deduplicated user-watched source (RSS, ICS, Luma calendar, or announcements page). */
export interface CustomSource {
  id: number;
  canonicalUrl: string;
  /** Exact URL to fetch and resolve relative links against (keeps www. and trailing slashes). */
  fetchUrl: string;
  kind: CustomSourceKind;
  title: string;
  contentHash: string | null;
  seenUrls: string[];
  lastCheckedAt: string | null;
  consecutiveFailures: number;
  pausedAt: string | null;
}

export interface CustomSourceInput {
  canonicalUrl: string;
  fetchUrl: string;
  kind: CustomSourceKind;
  title: string;
  contentHash: string | null;
  seenUrls: string[];
  lastCheckedAt: Date;
}

export interface CustomSourceScanUpdate {
  contentHash: string | null;
  seenUrls: string[];
  lastCheckedAt: Date;
  consecutiveFailures: number;
  pausedAt: Date | null;
}

export interface LlmCallRecord {
  /** Null for calls outside a scout run (scoring from the API, add-by-link). */
  runId: number | null;
  userId: string | null;
  purpose: LlmPurpose;
  url: string;
  model: string;
  /** ok, or why the output was unusable (refusal, max_tokens, invalid, error). */
  outcome: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  at: Date;
}

export type LlmReservation =
  { ok: true; id: number } | { ok: false; reason: "daily_cap" | "budget" };

export interface LlmReservationLimits {
  /** Per-user daily cap; interactiveOnly excludes cron rows (`run_id is not null`). */
  daily?: { since: Date; limit: number; interactiveOnly?: boolean };
  /** Global monthly budget, checked against the reservation's worst-case cost. */
  monthly?: { since: Date; budgetUsd: number };
}

export interface InsertOptions {
  /** Defaults to "scout". */
  origin?: StoredEvent["origin"];
  addedBy?: string | null;
}

/** The feed shows only events starting within this many days (SPEC "Ingestion" step 3). */
export const HORIZON_DAYS = 180;

export type ScoreModel = "haiku" | "heuristic";

/** How many recent profile hashes per user stay cached in user_event_scores. */
export const MAX_CACHED_PROFILE_HASHES = 3;

/** One user's score for one event (SPEC "Per-user scoring"). */
export interface UserScore {
  eventId: number;
  /** Integer 0–10. */
  score: number;
  /** "Why it fits you"; null for heuristic scores ("Quick match"). */
  reason: string | null;
  /** The four rubric parts and eligibility; null for heuristic scores or legacy rows. */
  parts?: ScoreParts | null;
  model: ScoreModel;
  /** The profile hash the score was made for; another hash means stale. */
  profileHash: string;
  /**
   * Hash of the event's card when it was scored (eventHash in scoring/match.ts): another hash
   * means the event's facts changed since. Null for rows scored before it was recorded.
   */
  eventHash?: string | null;
  scoredAt: string;
}

/** A Who's Going entry: only users who marked Going and opted in (SPEC "Who's Going"). */
export interface Goer {
  displayName: string;
  socialUrl: string | null;
}

export type DigestKind = "scheduled" | "manual";
/** sent: delivered to Resend. logged: kept back by MAIL_MODE=owner-only. failed: retried next cron. */
export type DigestStatus = "sent" | "logged" | "failed";

/** One digest attempt for a user (SPEC "Email digests via Resend"). */
export interface DigestRecord {
  kind: DigestKind;
  eventIds: number[];
  /** Resend's message id when sent. */
  resendId: string | null;
  status: DigestStatus;
  sentAt: string;
}

/** One day a user was active: at least one signed-in API request that UTC day. */
export interface ActivityDay {
  userId: string;
  /** UTC calendar day, YYYY-MM-DD. */
  day: string;
}

/** One scouted event as the source scorecard sees it (npm run sources). */
export interface ScorecardEvent {
  startsAt: string | null;
  endsAt: string | null;
  id: number;
  /** The adapter kind ("devpost", "rss", ...); the scorecard splits feed and page events by host. */
  source: string;
  canonicalUrl: string;
  status: EventStatus;
  unverifiedFields: string[];
}

/** A source's failure streak, as recorded after each scout run. */
export interface SourceHealthRow extends SourceHealth {
  name: string;
  lastError: string | null;
}

/** What the per-source scorecard reads (service role). */
export interface ScorecardData {
  /** Scout events first seen on or after the window start. */
  events: ScorecardEvent[];
  /** Users' Save / Going / Dismiss / Hide on those events. */
  statuses: { eventId: number; status: UserEventStatus }[];
  /** Extraction and escalation calls in the window, keyed by the page URL they read. */
  extractionCalls: { url: string; costUsd: number }[];
  health: SourceHealthRow[];
}

/** The first haiku score >= 8 for one user/event, joined with that user's current status. */
export interface ScoreQualityRow {
  userId: string;
  eventId: number;
  score: number;
  scoredAt: string;
  status: UserEventStatus | null;
}

/** An event as signed-in users may read it: column grants hide who added it and pipeline internals. */
export type PublicEvent = Omit<StoredEvent, "addedBy" | "listingText" | "dedupeHash" | "ratedAt">;

/**
 * One signed-in user's view of the data. SupabaseStore runs it with the user's JWT, so RLS decides
 * what it can read and write; MemoryStore filters by user id.
 */
export interface UserStore {
  readonly userId: string;
  /** Null until onboarding is saved. */
  getProfile(): Promise<Profile | null>;
  /** Saves onboarding or settings; the first save sets onboardedAt. */
  saveProfile(input: ProfileInput, profileHash: string, now: Date): Promise<Profile>;
  /** Ready events that haven't ended and start within HORIZON_DAYS (or have no dates). */
  readyEvents(now: Date): Promise<PublicEvent[]>;
  recordRecommendations(seen: number[], opened: number[], now: Date): Promise<void>;
  scores(): Promise<UserScore[]>;
  statuses(): Promise<Map<number, UserEventStatus>>;
  /**
   * Sets (or with null clears) this user's Save / Going / Dismiss / Hide on a ready event. False
   * when the event isn't one the user can see.
   */
  setStatus(eventId: number, status: UserEventStatus | null, now: Date): Promise<boolean>;
  /** Moves all currently dismissed events to 'hidden' (permanent removal from Dismissed). */
  clearDismissed(now: Date): Promise<number>;
  /** "N going" per ready event: opted-in goers only; events with none are absent. */
  goingCounts(eventIds: readonly number[]): Promise<Map<number, number>>;
  /** Opted-in goers of a ready event, earliest first. */
  goers(eventId: number): Promise<Goer[]>;
  /** Ids of events this user explicitly pasted by link ("Added by you"). */
  linkEventIds(): Promise<Set<number>>;
  /** Ids of private events surfaced via this user's watched sources (filtered normally, not "Added by you"). */
  sourceEventIds(): Promise<Set<number>>;
  /** Sources this user is watching on /sources (newest added first). */
  watchedSources(): Promise<WatchedSource[]>;
  /** Stops watching one custom source; true when the link existed and was removed. */
  removeUserSource(sourceId: number): Promise<boolean>;
}

/**
 * All data access (AGENTS.md): SupabaseStore in production, MemoryStore for E2E and offline runs.
 * Both pass the same contract suite (store-contract.ts).
 */
export interface Store {
  /**
   * Inserts the event as pending_extraction unless its canonical URL, dedupe hash or
   * (source, source id) is already known. Returns the new id, or null for a duplicate.
   */
  insertIfNew(event: ScoutedEvent, now: Date, options?: InsertOptions): Promise<number | null>;
  /**
   * The scout found a URL a user had added by link: the event becomes a scout event, visible to
   * everyone (link events are otherwise private to the users who added them).
   */
  promoteToScout(canonicalUrl: string, now: Date): Promise<void>;
  /** Refreshes pending listing evidence and changed calendar times on ready scout events. */
  refreshRegistrations(updates: RegistrationUpdate[]): Promise<void>;
  refreshListingText(event: ScoutedEvent, now: Date): Promise<void>;
  getEvent(eventId: number): Promise<StoredEvent | null>;
  /** The event stored under this canonical URL, in any status (add-by-link cache). */
  eventByUrl(canonicalUrl: string): Promise<StoredEvent | null>;
  /** Events in one status, oldest first (tests, seeding, scoring). */
  eventsByStatus(status: EventStatus, limit: number): Promise<StoredEvent[]>;
  /**
   * Scout events waiting for page extraction that haven't ended, least recently tried first. Link
   * events are never listed: their user-supplied URLs are fetched only through the SSRF guard.
   */
  eventsPendingExtraction(now: Date, limit: number): Promise<StoredEvent[]>;
  getExtraction(url: string): Promise<CachedExtraction | null>;
  /** Saves (or replaces) the cached extraction for a URL. */
  saveExtraction(extraction: CachedExtraction, now: Date): Promise<void>;
  /**
   * Writes extracted fields and the resulting status, if the event is still pending extraction.
   * Marks the event rated now, unless `keepRatedAt` (revalidation re-checks an old answer: it isn't
   * a new extraction, so --reextract's oldest-first order must not change). `closesAt` (undated
   * events only, from year-less page dates) replaces the stored closing time; null clears it.
   * `title` replaces a name that was only spelled by the event's URL.
   */
  applyExtraction(
    eventId: number,
    update: ExtractionUpdate,
    status: EventStatus,
    now: Date,
    options?: { keepRatedAt?: boolean; closesAt?: string | null; title?: string },
  ): Promise<void>;
  /**
   * Merges a ready scout event into another listing of the same event: it becomes `duplicate` of
   * `keepId` (a tombstone, so the scout never adds it again). Users' statuses on it move to the
   * kept event unless they already have one there, and so do their links ("Added by you"; a pasted
   * link wins over a watched-source one) and digest history (sent once is sent). False when either
   * event is not a ready scout event (nothing changes).
   */
  mergeDuplicate(dropId: number, keepId: number, now: Date): Promise<boolean>;
  /** The event a `duplicate` was merged into; null when the event is not a duplicate. */
  keptCopyOf(eventId: number): Promise<StoredEvent | null>;
  /** Closes ready events whose stored `closesAt` has passed; returns how many. */
  closeExpired(now: Date): Promise<number>;
  /** Closes these ready scout events (their pages are gone). Returns how many it closed. */
  closeEvents(eventIds: readonly number[], now: Date): Promise<number>;
  /** Moves an event to the back of the extraction queue (its page or call failed, not counted). */
  deferExtraction(eventId: number, now: Date): Promise<void>;
  /** Counts an unusable LLM answer for the event; after `maxAttempts` it becomes extraction_failed. */
  failExtraction(eventId: number, maxAttempts: number, now: Date): Promise<void>;
  /**
   * Re-extraction (scout --reextract): puts these ready events back in the extraction queue with a
   * fresh attempt count. By default scout events only; pass `includeLinks: true` only when the
   * caller fetches link events through the SSRF-guarded SafeHttp. Returns the ids requeued.
   */
  requeueForExtraction(
    eventIds: readonly number[],
    now: Date,
    options?: { includeLinks?: boolean },
  ): Promise<number[]>;
  /** Puts requeued events that are still pending back to ready, keeping their earlier fields. */
  restoreReady(eventIds: readonly number[], now: Date): Promise<void>;
  recordLlmCall(call: LlmCallRecord): Promise<void>;
  /**
   * Atomically reserves one paid LLM call at its worst-case cost before it starts. The inserted
   * row counts immediately toward daily and monthly caps, so concurrent serverless invocations
   * cannot pass the same read-then-write check; settleLlmCall replaces the reservation afterwards.
   */
  reserveLlmCall(
    call: Omit<LlmCallRecord, "outcome" | "inputTokens" | "outputTokens">,
    limits: LlmReservationLimits,
  ): Promise<LlmReservation>;
  /** Fills a reservation in with the call's real outcome and usage (never lowers it below zero). */
  settleLlmCall(
    reservationId: number,
    outcome: string,
    usage: { inputTokens: number; outputTokens: number },
    costUsd: number,
  ): Promise<void>;
  /**
   * LLM spend (USD) since `since`: the larger of the per-call log and the per-run totals, so a
   * failed cost-log write can't hide spend from the monthly cap.
   */
  llmSpendSince(since: Date): Promise<number>;
  startRun(now: Date): Promise<number>;
  finishRun(runId: number, stats: RunStats, now: Date): Promise<void>;
  /** Records one fetch of a source (`error` null on success) and returns its failure streak. */
  recordSourceRun(name: string, error: string | null, now: Date): Promise<SourceHealth>;
  getSetting(key: string): Promise<string | null>;
  saveSetting(key: string, value: string, now: Date): Promise<void>;
  /** Atomically reserves one Firecrawl scrape against the monthly (and optional per-user daily) cap. */
  takeFirecrawlQuota?(
    monthKey: string,
    monthLimit: number,
    now: Date,
    userQuota?: { key: string; limit: number },
  ): Promise<{ allowed: boolean; cap: "month" | "user" | null; monthCount: number }>;
  /** Curated city ids with at least one onboarded user (luma-nearby scouts these). */
  activeCityIds(): Promise<string[]>;

  // Users (service role: scoring, cron). User-facing reads go through forUser.
  /** The user-scoped store for a verified user and their access token. */
  forUser(userId: string, accessToken: string): UserStore;
  getProfile(userId: string): Promise<Profile | null>;
  onboardedUserIds(): Promise<string[]>;
  /** Ready events that haven't ended and start within HORIZON_DAYS (or have no dates). */
  readyEvents(now: Date): Promise<StoredEvent[]>;
  scoresFor(userId: string): Promise<UserScore[]>;
  statusesFor(userId: string): Promise<Map<number, UserEventStatus>>;
  /** Inserts or replaces the user's scores for these events. */
  saveScores(userId: string, scores: readonly UserScore[]): Promise<void>;
  /**
   * The user's LLM calls for one purpose since `since`, from the call log. With `interactiveOnly`,
   * excludes cron runs (`run_id is not null`) so scheduled or version-bump re-scores never eat the
   * user's daily interactive allowance.
   */
  llmCallsSince(
    userId: string,
    purpose: LlmPurpose,
    since: Date,
    options?: { interactiveOnly?: boolean },
  ): Promise<number>;
  /** Records that the user added this event by link (or via a watched source when `viaSource: true`). */
  addUserLink(
    userId: string,
    eventId: number,
    now: Date,
    options?: { viaSource?: boolean },
  ): Promise<void>;
  /** Ids of events the user explicitly pasted by link (service role: scoring). */
  linkEventIdsFor(userId: string): Promise<Set<number>>;
  /** Ids of private events linked via the user's watched sources (service role: scoring). */
  sourceEventIdsFor(userId: string): Promise<Set<number>>;

  // Active users (service role: the API records, npm run stats reads).
  /** Marks the user active on this UTC day (YYYY-MM-DD); repeat calls for the same day are no-ops. */
  recordActivity(userId: string, day: string): Promise<void>;
  /** Every (user, day) of activity on or after `sinceDay` (YYYY-MM-DD), oldest day first. */
  activitySince(sinceDay: string): Promise<ActivityDay[]>;
  /** First haiku scores >= 8 since `since`, joined with current user status (stats only). */
  recommendationStats(
    since: Date,
  ): Promise<{ seen: number; opened: number; saved: number; going: number }>;
  scoreQualitySince(since: Date): Promise<ScoreQualityRow[]>;

  // Source scorecard (service role: npm run sources).
  /** Scout events first seen since `since`, their users' statuses, extraction costs and source health. */
  scorecardSince(since: Date): Promise<ScorecardData>;

  // Digests (service role: cron, Send now, unsubscribe).
  /** The user's sign-in email, or null for an unknown user or one without an email. */
  userEmail(userId: string): Promise<string | null>;
  /** The user's digests sent at or after `since`, newest first. */
  digestsSince(userId: string, since: Date): Promise<DigestRecord[]>;
  recordDigest(userId: string, digest: Omit<DigestRecord, "sentAt">, now: Date): Promise<void>;
  /** Unsubscribe: sets digest frequency without touching anything else (no rescoring). */
  setDigestFrequency(userId: string, frequency: DigestFrequency): Promise<void>;

  // Personal watched sources (globally deduplicated across watchers).
  customSourceByUrl(canonicalUrl: string): Promise<CustomSource | null>;
  upsertCustomSource(input: CustomSourceInput, now: Date): Promise<CustomSource>;
  addUserSource(
    userId: string,
    sourceId: number,
    now: Date,
    maxSources?: number,
  ): Promise<"added" | "exists" | "limit_reached">;
  /** Active (unpaused) custom sources with at least one watching user. */
  activeCustomSources(): Promise<CustomSource[]>;
  userIdsWatchingSource(sourceId: number): Promise<string[]>;
  updateCustomSourceScan(
    sourceId: number,
    update: CustomSourceScanUpdate,
    now: Date,
  ): Promise<void>;
}
