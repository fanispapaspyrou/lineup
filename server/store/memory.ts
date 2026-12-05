import type {
  EventStatus,
  ExtractionUpdate,
  ScoutedEvent,
  StoredEvent,
} from "../pipeline/types.js";
import { NO_DETAILS } from "../pipeline/types.js";
import type {
  CachedExtraction,
  InsertOptions,
  LlmCallRecord,
  RunStats,
  SourceHealth,
  Store,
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
  /** Stand-in for onboarded profiles until M2 adds them. */
  readonly onboardedCityIds: string[] = [];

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
    return Promise.resolve([...new Set(this.onboardedCityIds)]);
  }
}
