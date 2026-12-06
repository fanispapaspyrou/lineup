import type {
  EventStatus,
  ExtractionUpdate,
  ScoutedEvent,
  StoredEvent,
} from "../pipeline/types.js";
import type { DigestFrequency, Profile, ProfileInput } from "../../src/shared/profile.js";
import type { ScoreParts, UserEventStatus } from "../../src/shared/api.js";

export type { ScoreParts, UserEventStatus };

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
}

export type LlmPurpose = "extract" | "escalate" | "score";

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
  /** The five 0–2 rubric parts; null for heuristic scores or legacy rows. */
  parts?: ScoreParts | null;
  model: ScoreModel;
  /** The profile hash the score was made for; another hash means stale. */
  profileHash: string;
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

/** An event as signed-in users may read it: column grants hide who added it and pipeline internals. */
export type PublicEvent = Omit<StoredEvent, "addedBy" | "listingText" | "dedupeHash">;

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
  /** Ids of events this user added by link ("Added by you"); only they see link-origin events. */
  linkEventIds(): Promise<Set<number>>;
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
  /** Updates the listing text of an already stored event that is still waiting for extraction. */
  refreshListingText(event: ScoutedEvent): Promise<void>;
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
  /** Writes extracted fields and the resulting status, if the event is still pending extraction. */
  applyExtraction(
    eventId: number,
    update: ExtractionUpdate,
    status: EventStatus,
    now: Date,
  ): Promise<void>;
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
  /** Records that the user added this event by link (idempotent). */
  addUserLink(userId: string, eventId: number, now: Date): Promise<void>;
  /** Ids of events the user added by link (service role: scoring). */
  linkEventIdsFor(userId: string): Promise<Set<number>>;

  // Digests (service role: cron, Send now, unsubscribe).
  /** The user's sign-in email, or null for an unknown user or one without an email. */
  userEmail(userId: string): Promise<string | null>;
  /** The user's digests sent at or after `since`, newest first. */
  digestsSince(userId: string, since: Date): Promise<DigestRecord[]>;
  recordDigest(userId: string, digest: Omit<DigestRecord, "sentAt">, now: Date): Promise<void>;
  /** Unsubscribe: sets digest frequency without touching anything else (no rescoring). */
  setDigestFrequency(userId: string, frequency: DigestFrequency): Promise<void>;
}
