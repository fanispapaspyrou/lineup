import { calendarRefresh, listingRefresh } from "../pipeline/calendar.js";
import { inWindow, profileHash } from "../scoring/match.js";
import type {
  RegistrationUpdate,
  EventStatus,
  ExtractionUpdate,
  ScoutedEvent,
  StoredEvent,
} from "../pipeline/types.js";
import { NO_DETAILS } from "../pipeline/types.js";
import type { DigestFrequency, Profile, ProfileInput } from "../../src/shared/profile.js";
import {
  MAX_CACHED_PROFILE_HASHES,
  type ActivityDay,
  type CachedExtraction,
  type CustomSource,
  type CustomSourceInput,
  type CustomSourceScanUpdate,
  type DigestRecord,
  type Goer,
  type InsertOptions,
  type LlmCallRecord,
  type LlmPurpose,
  type LlmReservation,
  type LlmReservationLimits,
  type PublicEvent,
  type RunStats,
  type ScoreQualityRow,
  type SourceHealth,
  type Store,
  type UserEventStatus,
  type UserScore,
  type ScorecardData,
  type UserStore,
  type WatchedSource,
} from "./store.js";

interface EventRow {
  event: StoredEvent;
  /** Pipeline only (see Store.applyExtraction). */
  closesAt?: string | null;
  /** Pipeline only (see Store.mergeDuplicate). */
  duplicateOf?: number;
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

  refreshRegistrations(updates: RegistrationUpdate[]): Promise<void> {
    for (const { event } of this.events) {
      if (event.origin !== "scout" || !["pending_extraction", "ready"].includes(event.status))
        continue;
      const change = updates.find(
        (u) =>
          (u.source === event.source && u.sourceId === event.sourceId) ||
          (event.source === "link" && u.canonicalUrl === event.canonicalUrl),
      );
      if (!change) continue;
      if (change.registration !== "confirmed") event.registration = change.registration;
      else if (event.registration === "cancelled") delete event.registration;
    }
    return Promise.resolve();
  }

  refreshListingText(event: ScoutedEvent, now: Date): Promise<void> {
    if (event.listingText === undefined) return Promise.resolve();
    for (const entry of this.events) {
      const row = entry.event;
      if (row.source !== event.source || row.sourceId !== event.sourceId || row.origin !== "scout")
        continue;
      if (row.status !== "ready" && row.status !== "pending_extraction") continue;
      const change = calendarRefresh(row, event);
      if (change) {
        Object.assign(row, change);
        entry.closesAt = null;
        entry.updatedAt = now.toISOString();
      } else if (event.source !== "luma" && event.source !== "ics") {
        const moved = listingRefresh(row, event);
        if (moved === null) continue;
        row.listingText = moved.listingText;
        if (moved.dates === undefined) continue;
        Object.assign(row, moved.dates);
        entry.closesAt = null;
        if (row.status === "ready") entry.updatedAt = now.toISOString();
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
            event.registration !== "cancelled" &&
            event.registration !== "sold-out" &&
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

  saveExtraction(extraction: CachedExtraction, now: Date): Promise<void> {
    this.extractions.set(extraction.url, { ...extraction, createdAt: now.toISOString() });
    return Promise.resolve();
  }

  applyExtraction(
    eventId: number,
    update: ExtractionUpdate,
    status: EventStatus,
    now: Date,
    options: { keepRatedAt?: boolean; closesAt?: string | null; title?: string } = {},
  ): Promise<void> {
    const row = this.find(eventId);
    if (row?.event.status === "pending_extraction") {
      const rated = options.keepRatedAt === true ? {} : { ratedAt: now.toISOString() };
      Object.assign(row.event, structuredClone(update), { status, ...rated });
      if (options.closesAt !== undefined) row.closesAt = options.closesAt;
      if (options.title !== undefined) row.event.title = options.title;
      row.updatedAt = now.toISOString();
    }
    return Promise.resolve();
  }

  mergeDuplicate(dropId: number, keepId: number, now: Date): Promise<boolean> {
    const drop = this.find(dropId);
    const keep = this.find(keepId);
    const mergeable = (row: EventRow | undefined): row is EventRow =>
      row?.event.status === "ready" && row.event.origin === "scout";
    if (dropId === keepId || !mergeable(drop) || !mergeable(keep)) return Promise.resolve(false);
    for (const [userId, mine] of this.statuses) {
      const status = mine.get(dropId);
      if (status === undefined) continue;
      mine.delete(dropId);
      if (mine.has(keepId)) continue;
      mine.set(keepId, status);
      // SQL keeps each status's time, so goers stay in time order; memory has no times and appends.
      if (status === "going") {
        this.goingOrder.set(keepId, [...(this.goingOrder.get(keepId) ?? []), userId]);
      }
    }
    this.goingOrder.delete(dropId);
    // "Added by you" follows the event; a pasted link (false) wins over a watched-source one.
    for (const mine of this.links.values()) {
      const viaSource = mine.get(dropId);
      if (viaSource === undefined) continue;
      mine.delete(dropId);
      mine.set(keepId, (mine.get(keepId) ?? true) && viaSource);
    }
    // Already emailed under the dropped listing counts as emailed under the kept one.
    for (const digests of this.digests.values()) {
      for (const digest of digests) {
        if (digest.eventIds.includes(dropId) && !digest.eventIds.includes(keepId))
          digest.eventIds.push(keepId);
      }
    }
    drop.event.status = "duplicate";
    drop.duplicateOf = keepId;
    drop.updatedAt = now.toISOString();
    return Promise.resolve(true);
  }

  keptCopyOf(eventId: number): Promise<StoredEvent | null> {
    const row = this.find(eventId);
    const keep =
      row?.event.status === "duplicate" && row.duplicateOf !== undefined
        ? this.find(row.duplicateOf)
        : undefined;
    return Promise.resolve(keep === undefined ? null : this.copy(keep));
  }

  closeExpired(now: Date): Promise<number> {
    let closed = 0;
    for (const row of this.events) {
      const at = row.closesAt ?? null;
      if (row.event.status === "ready" && at !== null && at < now.toISOString()) {
        row.event.status = "closed";
        row.updatedAt = now.toISOString();
        closed++;
      }
    }
    return Promise.resolve(closed);
  }

  closeEvents(eventIds: readonly number[], now: Date): Promise<number> {
    let closed = 0;
    for (const id of eventIds) {
      const row = this.find(id);
      if (row?.event.status !== "ready" || row.event.origin !== "scout") continue;
      row.event.status = "closed";
      row.updatedAt = now.toISOString();
      closed++;
    }
    return Promise.resolve(closed);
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

  private spendSince(since: Date): number {
    const sinceIso = since.toISOString();
    const calls = this.llmCalls
      .filter((call) => call.at.toISOString() >= sinceIso)
      .reduce((sum, call) => sum + call.costUsd, 0);
    const runs = this.runs
      .filter((run) => run.startedAt >= sinceIso)
      .reduce((sum, run) => sum + (run.stats?.costUsd ?? 0), 0);
    return Math.max(calls, runs);
  }

  reserveLlmCall(
    call: Omit<LlmCallRecord, "outcome" | "inputTokens" | "outputTokens">,
    limits: LlmReservationLimits,
  ): Promise<LlmReservation> {
    // No awaits inside the check-and-insert: in a single-threaded process this is atomic too.
    if (
      limits.monthly !== undefined &&
      this.spendSince(limits.monthly.since) + call.costUsd > limits.monthly.budgetUsd
    ) {
      return Promise.resolve({ ok: false, reason: "budget" });
    }
    if (limits.daily !== undefined) {
      const sinceIso = limits.daily.since.toISOString();
      const used = this.llmCalls.filter(
        (row) =>
          row.userId === call.userId &&
          row.purpose === call.purpose &&
          row.at.toISOString() >= sinceIso &&
          (limits.daily?.interactiveOnly !== true || row.runId === null),
      ).length;
      if (used >= limits.daily.limit) return Promise.resolve({ ok: false, reason: "daily_cap" });
    }
    const id = this.llmCalls.length;
    this.llmCalls.push({ ...call, outcome: "reserved", inputTokens: 0, outputTokens: 0 });
    return Promise.resolve({ ok: true, id });
  }

  settleLlmCall(
    reservationId: number,
    outcome: string,
    usage: { inputTokens: number; outputTokens: number },
    costUsd: number,
  ): Promise<void> {
    const row = this.llmCalls[reservationId];
    if (row !== undefined) {
      row.outcome = outcome;
      row.inputTokens = usage.inputTokens;
      row.outputTokens = usage.outputTokens;
      row.costUsd = costUsd;
    }
    return Promise.resolve();
  }

  llmSpendSince(since: Date): Promise<number> {
    return Promise.resolve(this.spendSince(since));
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

  takeFirecrawlQuota(
    monthKey: string,
    monthLimit: number,
    _now: Date,
    userQuota?: { key: string; limit: number },
  ): Promise<{ allowed: boolean; cap: "month" | "user" | null; monthCount: number }> {
    const parse = (raw: string | undefined): number => {
      const value = Number(raw);
      return Number.isFinite(value) ? value : 0;
    };
    const monthCount = parse(this.settings.get(monthKey));
    if (userQuota !== undefined) {
      const userCount = parse(this.settings.get(userQuota.key));
      if (userCount >= userQuota.limit) {
        return Promise.resolve({ allowed: false, cap: "user", monthCount });
      }
      if (monthCount >= monthLimit) {
        return Promise.resolve({ allowed: false, cap: "month", monthCount });
      }
      this.settings.set(userQuota.key, String(userCount + 1));
      this.settings.set(monthKey, String(monthCount + 1));
      return Promise.resolve({ allowed: true, cap: null, monthCount: monthCount + 1 });
    }
    if (monthCount >= monthLimit) {
      return Promise.resolve({ allowed: false, cap: "month", monthCount });
    }
    this.settings.set(monthKey, String(monthCount + 1));
    return Promise.resolve({ allowed: true, cap: null, monthCount: monthCount + 1 });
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
    return Promise.resolve(
      this.events
        .filter(({ event }) => event.status === "ready" && inWindow(event, now))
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

  /** userId -> Map<eventId, viaSource> (false = explicitly pasted, true = via watched source). */
  private readonly links = new Map<string, Map<number, boolean>>();

  addUserLink(
    userId: string,
    eventId: number,
    _now?: Date,
    options: { viaSource?: boolean } = {},
  ): Promise<void> {
    const mine = this.links.get(userId) ?? new Map<number, boolean>();
    const viaSource = options.viaSource === true;
    if (!viaSource || !mine.has(eventId)) mine.set(eventId, viaSource);
    this.links.set(userId, mine);
    return Promise.resolve();
  }

  linkEventIdsFor(userId: string): Promise<Set<number>> {
    const out = new Set<number>();
    for (const [id, viaSource] of this.links.get(userId) ?? []) {
      if (!viaSource) out.add(id);
    }
    return Promise.resolve(out);
  }

  sourceEventIdsFor(userId: string): Promise<Set<number>> {
    const out = new Set<number>();
    for (const [id, viaSource] of this.links.get(userId) ?? []) {
      if (viaSource) out.add(id);
    }
    return Promise.resolve(out);
  }

  saveScores(userId: string, scores: readonly UserScore[]): Promise<void> {
    if (scores.length === 0) return Promise.resolve();
    const mine = this.scores.get(userId) ?? new Map<string, UserScore>();
    for (const score of scores) {
      // Like first_scored_at in Postgres: set on the first save of a row, kept on re-scores.
      const firstKey = `${userId}:${String(score.eventId)}:${score.profileHash}`;
      if (!this.firstScoredAt.has(firstKey)) this.firstScoredAt.set(firstKey, score.scoredAt);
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

  /** "userId|day" keys: one per user per active UTC day. */
  private readonly activity = new Set<string>();

  recordActivity(userId: string, day: string): Promise<void> {
    this.activity.add(`${userId}|${day}`);
    return Promise.resolve();
  }

  scorecardSince(since: Date): Promise<ScorecardData> {
    const sinceIso = since.toISOString();
    const rows = this.events.filter(
      (row) => row.event.origin === "scout" && row.firstSeenAt >= sinceIso,
    );
    const ids = new Set(rows.map((row) => row.event.id));
    const statuses: ScorecardData["statuses"] = [];
    for (const byEvent of this.statuses.values()) {
      for (const [eventId, status] of byEvent) {
        if (ids.has(eventId)) statuses.push({ eventId, status });
      }
    }
    return Promise.resolve({
      events: rows.map(({ event }) => ({
        id: event.id,
        source: event.source,
        startsAt: event.startsAt,
        endsAt: event.endsAt,
        canonicalUrl: event.canonicalUrl,
        status: event.status,
        unverifiedFields: [...event.unverifiedFields],
      })),
      statuses,
      extractionCalls: this.llmCalls
        .filter(
          (call) =>
            (call.purpose === "extract" || call.purpose === "escalate") &&
            call.at.toISOString() >= sinceIso,
        )
        .map((call) => ({ url: call.url, costUsd: call.costUsd })),
      health: [...this.health].map(([name, row]) => ({ name, ...row })),
    });
  }

  activitySince(sinceDay: string): Promise<ActivityDay[]> {
    const rows: ActivityDay[] = [];
    for (const key of this.activity) {
      const [userId = "", day = ""] = key.split("|");
      if (day >= sinceDay) rows.push({ userId, day });
    }
    rows.sort((a, b) => a.day.localeCompare(b.day) || a.userId.localeCompare(b.userId));
    return Promise.resolve(rows);
  }

  private readonly views = new Map<
    string,
    { userId: string; id: number; seenAt: number; opened: boolean }
  >();

  async recordViews(userId: string, seen: number[], opened: number[], now: Date): Promise<void> {
    const scored = new Set(
      (await this.scoresFor(userId)).filter((s) => s.model === "haiku").map((s) => s.eventId),
    );
    for (const id of new Set([...seen, ...opened])) {
      const event = this.find(id)?.event;
      if (event?.origin !== "scout" || event.status !== "ready" || !scored.has(id)) continue;
      const key = userId + ":" + String(id);
      const view = this.views.get(key) ?? { userId, id, seenAt: now.getTime(), opened: false };
      if (opened.includes(id)) view.opened = true;
      this.views.set(key, view);
    }
  }

  recommendationStats(since: Date) {
    const stats = { seen: 0, opened: 0, saved: 0, going: 0 };
    for (const view of this.views.values()) {
      if (view.seenAt < since.getTime()) continue;
      stats.seen++;
      if (view.opened) stats.opened++;
      const status = this.statuses.get(view.userId)?.get(view.id);
      if (status === "saved" || status === "going") stats[status]++;
    }
    return Promise.resolve(stats);
  }

  private readonly firstScoredAt = new Map<string, string>();

  scoreQualitySince(since: Date): Promise<ScoreQualityRow[]> {
    const sinceIso = since.toISOString();
    const first = new Map<string, { score: UserScore; at: string }>();
    for (const [userId, scores] of this.scores) {
      for (const score of scores.values()) {
        if (score.model !== "haiku" || score.score < 8) continue;
        const key = `${userId}|${String(score.eventId)}`;
        const at =
          this.firstScoredAt.get(`${userId}:${String(score.eventId)}:${score.profileHash}`) ??
          score.scoredAt;
        const previous = first.get(key);
        if (previous === undefined || at < previous.at) first.set(key, { score, at });
      }
    }
    // First ever (a re-score keeps its row's first time), then the window.
    const inWindow = [...first.entries()].filter(([, entry]) => entry.at >= sinceIso);
    const rows = inWindow.map(([key, { score, at }]) => {
      const [userId = ""] = key.split("|");
      return {
        userId,
        eventId: score.eventId,
        score: score.score,
        scoredAt: at,
        status: this.statuses.get(userId)?.get(score.eventId) ?? null,
      };
    });
    rows.sort((a, b) => a.scoredAt.localeCompare(b.scoredAt) || a.userId.localeCompare(b.userId));
    return Promise.resolve(rows);
  }

  private readonly emails = new Map<string, string>();
  private readonly digests = new Map<string, DigestRecord[]>();
  private readonly customSources: CustomSource[] = [];
  /** userId -> Map<sourceId, addedAtIso> */
  private readonly userSources = new Map<string, Map<number, string>>();
  private nextCustomSourceId = 1;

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

  customSourceByUrl(canonicalUrl: string): Promise<CustomSource | null> {
    const found = this.customSources.find((source) => source.canonicalUrl === canonicalUrl);
    return Promise.resolve(found === undefined ? null : structuredClone(found));
  }

  upsertCustomSource(input: CustomSourceInput): Promise<CustomSource> {
    const existing = this.customSources.find(
      (source) => source.canonicalUrl === input.canonicalUrl,
    );
    if (existing !== undefined) {
      existing.fetchUrl = input.fetchUrl;
      existing.kind = input.kind;
      existing.title = input.title;
      existing.contentHash = input.contentHash;
      existing.seenUrls = [...input.seenUrls];
      existing.lastCheckedAt = input.lastCheckedAt.toISOString();
      existing.consecutiveFailures = 0;
      existing.pausedAt = null;
      return Promise.resolve(structuredClone(existing));
    }
    const created: CustomSource = {
      id: this.nextCustomSourceId++,
      canonicalUrl: input.canonicalUrl,
      fetchUrl: input.fetchUrl,
      kind: input.kind,
      title: input.title,
      contentHash: input.contentHash,
      seenUrls: [...input.seenUrls],
      lastCheckedAt: input.lastCheckedAt.toISOString(),
      consecutiveFailures: 0,
      pausedAt: null,
    };
    this.customSources.push(created);
    return Promise.resolve(structuredClone(created));
  }

  addUserSource(
    userId: string,
    sourceId: number,
    now: Date,
    maxSources = 3,
  ): Promise<"added" | "exists" | "limit_reached"> {
    const mine = this.userSources.get(userId) ?? new Map<number, string>();
    if (mine.has(sourceId)) return Promise.resolve("exists");
    if (mine.size >= maxSources) return Promise.resolve("limit_reached");
    mine.set(sourceId, now.toISOString());
    this.userSources.set(userId, mine);
    return Promise.resolve("added");
  }

  watchedSourcesFor(userId: string): WatchedSource[] {
    const mine = this.userSources.get(userId);
    if (mine === undefined) return [];
    const out: WatchedSource[] = [];
    for (const [sourceId, addedAt] of mine) {
      const source = this.customSources.find((item) => item.id === sourceId);
      if (source === undefined) continue;
      out.push({
        id: source.id,
        url: source.fetchUrl,
        kind: source.kind,
        title: source.title,
        lastCheckedAt: source.lastCheckedAt,
        pausedAt: source.pausedAt,
        addedAt,
      });
    }
    return out.sort((a, b) =>
      a.addedAt > b.addedAt ? -1 : a.addedAt < b.addedAt ? 1 : b.id - a.id,
    );
  }

  removeUserSourceFor(userId: string, sourceId: number): boolean {
    return this.userSources.get(userId)?.delete(sourceId) ?? false;
  }

  activeCustomSources(): Promise<CustomSource[]> {
    const watched = new Set<number>();
    for (const mine of this.userSources.values()) {
      for (const id of mine.keys()) watched.add(id);
    }
    return Promise.resolve(
      this.customSources
        .filter((source) => watched.has(source.id) && source.pausedAt === null)
        .map((source) => structuredClone(source)),
    );
  }

  userIdsWatchingSource(sourceId: number): Promise<string[]> {
    const ids: string[] = [];
    for (const [userId, mine] of this.userSources) {
      if (mine.has(sourceId)) ids.push(userId);
    }
    return Promise.resolve(ids);
  }

  updateCustomSourceScan(sourceId: number, update: CustomSourceScanUpdate): Promise<void> {
    const source = this.customSources.find((item) => item.id === sourceId);
    if (source !== undefined) {
      source.contentHash = update.contentHash;
      source.seenUrls = [...update.seenUrls];
      source.lastCheckedAt = update.lastCheckedAt.toISOString();
      source.consecutiveFailures = update.consecutiveFailures;
      source.pausedAt = update.pausedAt === null ? null : update.pausedAt.toISOString();
    }
    return Promise.resolve();
  }
}

function toPublic(event: StoredEvent): PublicEvent {
  const { addedBy, listingText, dedupeHash, ratedAt, ...rest } = event;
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

  recordRecommendations(seen: number[], opened: number[], now: Date) {
    return this.store.recordViews(this.userId, seen, opened, now);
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

  sourceEventIds(): Promise<Set<number>> {
    return this.store.sourceEventIdsFor(this.userId);
  }

  watchedSources(): Promise<WatchedSource[]> {
    return Promise.resolve(this.store.watchedSourcesFor(this.userId));
  }

  removeUserSource(sourceId: number): Promise<boolean> {
    return Promise.resolve(this.store.removeUserSourceFor(this.userId, sourceId));
  }
}
