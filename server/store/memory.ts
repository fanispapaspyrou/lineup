import { profileHash } from "../scoring/match.js";
import type {
  EventStatus,
  ExtractionUpdate,
  ScoutedEvent,
  StoredEvent,
} from "../pipeline/types.js";
import { NO_DETAILS } from "../pipeline/types.js";
import type { DigestFrequency, Profile, ProfileInput } from "../../src/shared/profile.js";
import {
  HORIZON_DAYS,
  MAX_CACHED_PROFILE_HASHES,
  type CachedExtraction,
  type DigestRecord,
  type Goer,
  type InsertOptions,
  type LlmCallRecord,
  type LlmPurpose,
  type PublicEvent,
  type RunStats,
  type SourceHealth,
  type Store,
  type UserEventStatus,
  type UserScore,
  type UserStore,
} from "./store.js";

interface EventRow {
  event: StoredEvent;
  extractAttempts: number;
  firstSeenAt: string;
  updatedAt: string;
}

interface RunRow {
  id: number;
  startedAt: string;
  finishedAt: string | null;
  stats: RunStats | null;
}

interface HealthRow extends SourceHealth {
  lastError: string | null;
}

/** In-process Store for E2E, replay runs and tests (no Docker here, so no local Postgres). */
export class MemoryStore implements Store {
  private readonly events: EventRow[] = [];
  private readonly extractions = new Map<string, CachedExtraction>();
  readonly llmCalls: LlmCallRecord[] = [];
  private readonly runs: RunRow[] = [];
  private readonly health = new Map<string, HealthRow>();
  private readonly settings = new Map<string, string>();
  private readonly profiles = new Map<string, Profile>();
  /** Keyed by `${eventId}:${profileHash}` per user; pruned to MAX_CACHED_PROFILE_HASHES hashes. */
  private readonly scores = new Map<string, Map<string, UserScore>>();
  private readonly statuses = new Map<string, Map<number, UserEventStatus>>();

  /** Users in the order they marked Going, per event (status updated_at in SQL). */
  private readonly goingOrder = new Map<number, string[]>();

  private nextEventId = 1;

  private copy(row: EventRow): StoredEvent {
    return structuredClone(row.event);
  }

  private find(eventId: number): EventRow | undefined {
    return this.events.find((row) => row.event.id === eventId);
  }

  insertIfNew(event: ScoutedEvent, now: Date, options: InsertOptions = {}): Promise<number | null> {
    const duplicate = this.events.some(
      ({ event: row }) =>
        row.canonicalUrl === event.canonicalUrl ||
        (event.dedupeHash !== null && row.dedupeHash === event.dedupeHash) ||
        (row.source === event.source && row.sourceId === event.sourceId),
    );
    if (duplicate) return Promise.resolve(null);
    const at = now.toISOString();
    const id = this.nextEventId++;
    this.events.push({
      event: {
        ...structuredClone(event),
        ...NO_DETAILS,
        id,
        status: "pending_extraction",
        origin: options.origin ?? "scout",
        addedBy: options.addedBy ?? null,
      },
      extractAttempts: 0,
      firstSeenAt: at,
      updatedAt: at,
    });
    return Promise.resolve(id);
  }

  promoteToScout(canonicalUrl: string, now: Date): Promise<void> {
    for (const row of this.events) {
      if (row.event.canonicalUrl === canonicalUrl && row.event.origin === "link") {
        row.event.origin = "scout";
        row.updatedAt = now.toISOString();
      }
    }
    return Promise.resolve();
  }

  /** RLS stand-in ("events: read ready"): scout events, or link events this user added. */
  canSee(userId: string, event: StoredEvent): boolean {
    return event.origin === "scout" || (this.links.get(userId)?.has(event.id) ?? false);
  }

  refreshListingText(event: ScoutedEvent): Promise<void> {
    if (event.listingText === undefined) return Promise.resolve();
    for (const { event: row } of this.events) {
      if (
        row.source === event.source &&
        row.sourceId === event.sourceId &&
        row.status === "pending_extraction"
      ) {
        row.listingText = event.listingText;
      }
    }
    return Promise.resolve();
  }

  getEvent(eventId: number): Promise<StoredEvent | null> {
    const row = this.find(eventId);
    return Promise.resolve(row === undefined ? null : this.copy(row));
  }

  eventByUrl(canonicalUrl: string): Promise<StoredEvent | null> {
    const row = this.events.find(({ event }) => event.canonicalUrl === canonicalUrl);
    return Promise.resolve(row === undefined ? null : this.copy(row));
  }

  eventsByStatus(status: EventStatus, limit: number): Promise<StoredEvent[]> {
    return Promise.resolve(
      this.events
        .filter((row) => row.event.status === status)
        .sort((a, b) => a.event.id - b.event.id)
        .slice(0, limit)
        .map((row) => this.copy(row)),
    );
  }

  eventsPendingExtraction(now: Date, limit: number): Promise<StoredEvent[]> {
    const nowIso = now.toISOString();
    return Promise.resolve(
      this.events
        .filter(
          ({ event }) =>
            event.status === "pending_extraction" &&
            event.origin === "scout" &&
            (event.endsAt === null || event.endsAt >= nowIso),
        )
        .sort((a, b) =>
          a.updatedAt === b.updatedAt
            ? a.event.id - b.event.id
            : a.updatedAt < b.updatedAt
              ? -1
              : 1,
        )
        .slice(0, limit)
        .map((row) => this.copy(row)),
    );
  }

  getExtraction(url: string): Promise<CachedExtraction | null> {
    const row = this.extractions.get(url);
    return Promise.resolve(row === undefined ? null : { ...row });
  }

  saveExtraction(extraction: CachedExtraction): Promise<void> {
    this.extractions.set(extraction.url, { ...extraction });
    return Promise.resolve();
  }

  applyExtraction(
    eventId: number,
    update: ExtractionUpdate,
    status: EventStatus,
    now: Date,
  ): Promise<void> {
    const row = this.find(eventId);
    if (row?.event.status === "pending_extraction") {
      Object.assign(row.event, structuredClone(update), { status });
      row.updatedAt = now.toISOString();
    }
    return Promise.resolve();
  }

  deferExtraction(eventId: number, now: Date): Promise<void> {
    const row = this.find(eventId);
    if (row?.event.status === "pending_extraction") row.updatedAt = now.toISOString();
    return Promise.resolve();
  }

  requeueForExtraction(
    eventIds: readonly number[],
    now: Date,
    options: { includeLinks?: boolean } = {},
  ): Promise<number[]> {
    const requeued: number[] = [];
    for (const eventId of eventIds) {
      const row = this.find(eventId);
      if (row?.event.status !== "ready") continue;
      if (row.event.origin !== "scout" && options.includeLinks !== true) continue;
      row.event.status = "pending_extraction";
      row.extractAttempts = 0;
      row.updatedAt = now.toISOString();
      requeued.push(eventId);
    }
    return Promise.resolve(requeued);
  }

  restoreReady(eventIds: readonly number[], now: Date): Promise<void> {
    for (const eventId of eventIds) {
      const row = this.find(eventId);
      if (row?.event.status !== "pending_extraction") continue;
      row.event.status = "ready";
      row.updatedAt = now.toISOString();
    }
    return Promise.resolve();
  }

  failExtraction(eventId: number, maxAttempts: number, now: Date): Promise<void> {
    const row = this.find(eventId);
    if (row?.event.status === "pending_extraction") {
      row.extractAttempts++;
      if (row.extractAttempts >= maxAttempts) row.event.status = "extraction_failed";
      row.updatedAt = now.toISOString();
    }
    return Promise.resolve();
  }

  recordLlmCall(call: LlmCallRecord): Promise<void> {
    this.llmCalls.push({ ...call });
    return Promise.resolve();
  }

  llmSpendSince(since: Date): Promise<number> {
    const sinceIso = since.toISOString();
    const calls = this.llmCalls
      .filter((call) => call.at.toISOString() >= sinceIso)
      .reduce((sum, call) => sum + call.costUsd, 0);
    const runs = this.runs
      .filter((run) => run.startedAt >= sinceIso)
      .reduce((sum, run) => sum + (run.stats?.costUsd ?? 0), 0);
    return Promise.resolve(Math.max(calls, runs));
  }

  startRun(now: Date): Promise<number> {
    const id = this.runs.length + 1;
    this.runs.push({ id, startedAt: now.toISOString(), finishedAt: null, stats: null });
    return Promise.resolve(id);
  }

  finishRun(runId: number, stats: RunStats, now: Date): Promise<void> {
    const run = this.runs.find((candidate) => candidate.id === runId);
    if (run !== undefined) {
      run.finishedAt = now.toISOString();
      run.stats = structuredClone(stats);
    }
    return Promise.resolve();
  }

  recordSourceRun(name: string, error: string | null, now: Date): Promise<SourceHealth> {
    const previous = this.health.get(name);
    const row: HealthRow =
      error === null
        ? { consecutiveFailures: 0, failingSince: null, lastError: null }
        : {
            consecutiveFailures: (previous?.consecutiveFailures ?? 0) + 1,
            failingSince: previous?.failingSince ?? now.toISOString(),
            lastError: error,
          };
    this.health.set(name, row);
    return Promise.resolve({
      consecutiveFailures: row.consecutiveFailures,
      failingSince: row.failingSince,
    });
  }

  getSetting(key: string): Promise<string | null> {
    return Promise.resolve(this.settings.get(key) ?? null);
  }

  saveSetting(key: string, value: string): Promise<void> {
    this.settings.set(key, value);
    return Promise.resolve();
  }

  activeCityIds(): Promise<string[]> {
    const ids = [...this.profiles.values()].flatMap((profile) =>
      profile.cityId === null ? [] : [profile.cityId],
    );
    return Promise.resolve([...new Set(ids)]);
  }

  /** No JWT here: the verified user id stands in for RLS. */
  forUser(userId: string): UserStore {
    return new MemoryUserStore(this, userId);
  }

  getProfile(userId: string): Promise<Profile | null> {
    const profile = this.profiles.get(userId);
    return Promise.resolve(profile === undefined ? null : structuredClone(profile));
  }

  /** Used by MemoryUserStore (RLS stand-in: a user writes only their own row). */
  putProfile(userId: string, input: ProfileInput, _storedHash: string, now: Date): Profile {
    const onboardedAt = this.profiles.get(userId)?.onboardedAt ?? now.toISOString();
    // Like SupabaseStore: the hash is computed from the profile (SCORING_VERSION included).
    const profile: Profile = {
      ...structuredClone(input),
      id: userId,
      profileHash: profileHash(input),
      onboardedAt,
    };
    this.profiles.set(userId, profile);
    return structuredClone(profile);
  }

  onboardedUserIds(): Promise<string[]> {
    return Promise.resolve([...this.profiles.keys()]);
  }

  readyEvents(now: Date): Promise<StoredEvent[]> {
    const nowIso = now.toISOString();
    const horizonIso = new Date(now.getTime() + HORIZON_DAYS * 86_400_000).toISOString();
    return Promise.resolve(
      this.events
        .filter(({ event }) => {
          if (event.status !== "ready") return false;
          if (event.startsAt !== null && event.startsAt > horizonIso) return false;
          const end = event.endsAt ?? event.startsAt;
          return end === null || end >= nowIso;
        })
        .sort((a, b) => a.event.id - b.event.id)
        .map((row) => this.copy(row)),
    );
  }

  scoresFor(userId: string): Promise<UserScore[]> {
    return Promise.resolve(
      [...(this.scores.get(userId)?.values() ?? [])].map((score) => ({
        ...score,
        parts: score.parts === undefined || score.parts === null ? null : { ...score.parts },
      })),
    );
  }

  statusesFor(userId: string): Promise<Map<number, UserEventStatus>> {
    return Promise.resolve(new Map(this.statuses.get(userId)));
  }

  /** UserStore.setStatus for one user; only ready events, as RLS allows in Supabase. */
  setStatusFor(userId: string, eventId: number, status: UserEventStatus | null): boolean {
    const row = this.events.find(({ event }) => event.id === eventId);
    if (row?.event.status !== "ready" || !this.canSee(userId, row.event)) return false;
    const mine = this.statuses.get(userId) ?? new Map<number, UserEventStatus>();
    const previous = mine.get(eventId);
    if (status === null) mine.delete(eventId);
    else mine.set(eventId, status);
    this.statuses.set(userId, mine);
    if (status !== previous) {
      const order = (this.goingOrder.get(eventId) ?? []).filter((id) => id !== userId);
      if (status === "going") order.push(userId);
      this.goingOrder.set(eventId, order);
    }
    return true;
  }

  /** Moves every dismissed event for this user to 'hidden' and returns how many changed. */
  clearDismissedFor(userId: string): number {
    const mine = this.statuses.get(userId);
    if (mine === undefined) return 0;
    let cleared = 0;
    for (const [eventId, status] of mine) {
      if (status === "dismissed") {
        mine.set(eventId, "hidden");
        cleared++;
      }
    }
    return cleared;
  }

  /** Opted-in goers of a ready event, in the order they marked Going (event_goers in SQL). */
  goersOf(viewerId: string, eventId: number): Goer[] {
    const event = this.find(eventId)?.event;
    if (event?.status !== "ready" || !this.canSee(viewerId, event)) return [];
    const goers: Goer[] = [];
    for (const userId of this.goingOrder.get(eventId) ?? []) {
      const profile = this.profiles.get(userId);
      if (this.statuses.get(userId)?.get(eventId) !== "going" || profile?.showGoing !== true)
        continue;
      goers.push({ displayName: profile.displayName, socialUrl: profile.socialUrl });
    }
    return goers;
  }

  private readonly links = new Map<string, Set<number>>();

  addUserLink(userId: string, eventId: number): Promise<void> {
    const mine = this.links.get(userId) ?? new Set<number>();
    mine.add(eventId);
    this.links.set(userId, mine);
    return Promise.resolve();
  }

  linkEventIdsFor(userId: string): Promise<Set<number>> {
    return Promise.resolve(new Set(this.links.get(userId)));
  }

  saveScores(userId: string, scores: readonly UserScore[]): Promise<void> {
    if (scores.length === 0) return Promise.resolve();
    const mine = this.scores.get(userId) ?? new Map<string, UserScore>();
    for (const score of scores) {
      mine.set(`${String(score.eventId)}:${score.profileHash}`, {
        ...score,
        parts: score.parts === undefined || score.parts === null ? null : { ...score.parts },
      });
    }
    // Prune older profile hashes beyond MAX_CACHED_PROFILE_HASHES (most recently scored first).
    const latestByHash = new Map<string, string>();
    for (const score of mine.values()) {
      const prev = latestByHash.get(score.profileHash);
      if (prev === undefined || score.scoredAt > prev)
        latestByHash.set(score.profileHash, score.scoredAt);
    }
    if (latestByHash.size > MAX_CACHED_PROFILE_HASHES) {
      const keep = new Set(
        [...latestByHash.entries()]
          .sort((a, b) => (a[1] !== b[1] ? (a[1] < b[1] ? 1 : -1) : a[0] < b[0] ? 1 : -1))
          .slice(0, MAX_CACHED_PROFILE_HASHES)
          .map(([hash]) => hash),
      );
      for (const [key, score] of mine) {
        if (!keep.has(score.profileHash)) mine.delete(key);
      }
    }
    this.scores.set(userId, mine);
    return Promise.resolve();
  }

  private readonly emails = new Map<string, string>();
  private readonly digests = new Map<string, DigestRecord[]>();

  /** Replay auth registers each sign-up's email here (Supabase reads it from auth.users). */
  setUserEmail(userId: string, email: string): void {
    this.emails.set(userId, email);
  }

  userEmail(userId: string): Promise<string | null> {
    return Promise.resolve(this.emails.get(userId) ?? null);
  }

  digestsSince(userId: string, since: Date): Promise<DigestRecord[]> {
    const sinceIso = since.toISOString();
    return Promise.resolve(
      (this.digests.get(userId) ?? [])
        .filter((digest) => digest.sentAt >= sinceIso)
        .sort((a, b) => (a.sentAt < b.sentAt ? 1 : a.sentAt > b.sentAt ? -1 : 0))
        .map((digest) => structuredClone(digest)),
    );
  }

  recordDigest(userId: string, digest: Omit<DigestRecord, "sentAt">, now: Date): Promise<void> {
    const mine = this.digests.get(userId) ?? [];
    mine.push({ ...structuredClone(digest), sentAt: now.toISOString() });
    this.digests.set(userId, mine);
    return Promise.resolve();
  }

  setDigestFrequency(userId: string, frequency: DigestFrequency): Promise<void> {
    const profile = this.profiles.get(userId);
    if (profile !== undefined) profile.digestFrequency = frequency;
    return Promise.resolve();
  }

  llmCallsSince(
    userId: string,
    purpose: LlmPurpose,
    since: Date,
    options: { interactiveOnly?: boolean } = {},
  ): Promise<number> {
    const sinceIso = since.toISOString();
    return Promise.resolve(
      this.llmCalls.filter(
        (call) =>
          call.userId === userId &&
          call.purpose === purpose &&
          call.at.toISOString() >= sinceIso &&
          (options.interactiveOnly !== true || call.runId === null),
      ).length,
    );
  }
}

function toPublic(event: StoredEvent): PublicEvent {
  const { addedBy, listingText, dedupeHash, ...rest } = event;
  return rest;
}

class MemoryUserStore implements UserStore {
  readonly userId: string;
  private readonly store: MemoryStore;

  constructor(store: MemoryStore, userId: string) {
    this.store = store;
    this.userId = userId;
  }

  getProfile(): Promise<Profile | null> {
    return this.store.getProfile(this.userId);
  }

  saveProfile(input: ProfileInput, profileHash: string, now: Date): Promise<Profile> {
    return Promise.resolve(this.store.putProfile(this.userId, input, profileHash, now));
  }

  async readyEvents(now: Date): Promise<PublicEvent[]> {
    return (await this.store.readyEvents(now))
      .filter((event) => this.store.canSee(this.userId, event))
      .map(toPublic);
  }

  scores(): Promise<UserScore[]> {
    return this.store.scoresFor(this.userId);
  }

  statuses(): Promise<Map<number, UserEventStatus>> {
    return this.store.statusesFor(this.userId);
  }

  setStatus(eventId: number, status: UserEventStatus | null): Promise<boolean> {
    return Promise.resolve(this.store.setStatusFor(this.userId, eventId, status));
  }

  clearDismissed(): Promise<number> {
    return Promise.resolve(this.store.clearDismissedFor(this.userId));
  }

  goingCounts(eventIds: readonly number[]): Promise<Map<number, number>> {
    const counts = new Map<number, number>();
    for (const id of new Set(eventIds)) {
      const going = this.store.goersOf(this.userId, id).length;
      if (going > 0) counts.set(id, going);
    }
    return Promise.resolve(counts);
  }

  goers(eventId: number): Promise<Goer[]> {
    return Promise.resolve(this.store.goersOf(this.userId, eventId));
  }

  linkEventIds(): Promise<Set<number>> {
    return this.store.linkEventIdsFor(this.userId);
  }
}
