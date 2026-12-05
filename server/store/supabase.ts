import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database, Json } from "../db/database.types.js";
import { eventTypeSchema } from "../pipeline/event-type.js";
import type {
  EventStatus,
  ExtractionUpdate,
  ScoutedEvent,
  StoredEvent,
} from "../pipeline/types.js";
import type {
  CachedExtraction,
  InsertOptions,
  LlmCallRecord,
  RunStats,
  SourceHealth,
  Store,
} from "./store.js";

type Client = SupabaseClient<Database>;
type EventRow = Database["public"]["Tables"]["events"]["Row"];

const statusSchema = z.enum([
  "pending_extraction",
  "ready",
  "closed",
  "rejected",
  "extraction_failed",
] satisfies EventStatus[]);
const accessSchema = z.enum(["open", "application", "invite"]).nullable();
const originSchema = z.enum(["scout", "link"]);

/** Postgres returns timestamptz as "2026-12-05 10:00:00+00"; the app uses ISO strings with Z. */
function iso(value: string | null): string | null {
  return value === null ? null : new Date(value).toISOString();
}

function toStoredEvent(row: EventRow): StoredEvent {
  return {
    id: row.id,
    status: statusSchema.parse(row.status),
    origin: originSchema.parse(row.origin),
    addedBy: row.added_by,
    source: row.source,
    sourceId: row.source_id,
    canonicalUrl: row.canonical_url,
    dedupeHash: row.dedupe_hash,
    title: row.title,
    organiser: row.organiser,
    type: eventTypeSchema.parse(row.type),
    startsAt: iso(row.starts_at),
    endsAt: iso(row.ends_at),
    timezone: row.timezone,
    locationText: row.location_text,
    isOnline: row.is_online,
    scoutedCityId: row.scouted_city_id,
    accessType: accessSchema.parse(row.access_type),
    registerUrl: row.register_url,
    prizes: row.prizes,
    tags: row.tags,
    unverifiedFields: row.unverified_fields,
    ...(row.listing_text === null ? {} : { listingText: row.listing_text }),
    city: row.city,
    country: row.country,
    registerSteps: row.register_steps,
    applyDeadline: iso(row.apply_deadline),
    resultsDate: iso(row.results_date),
    cost: row.cost,
    travelSupport: row.travel_support,
    eligibility: row.eligibility,
    summary: row.summary,
  };
}

interface Result<T> {
  data: T;
  error: { message: string } | null;
}

/** Throws the PostgREST error with the operation's name (never the row data). */
function check<T>(operation: string, result: Result<T>): T {
  if (result.error !== null) throw new Error(`${operation}: ${result.error.message}`);
  return result.data;
}

/** Like check, for queries that always return data on success (lists, single()). */
function checkData<T>(operation: string, result: Result<T>): NonNullable<T> {
  const data = check(operation, result);
  if (data === null || data === undefined) throw new Error(`${operation}: no data`);
  return data;
}

/**
 * Production Store over Supabase Postgres with the service-role key (ingestion, scoring, digests).
 * User-scoped reads will use a JWT-scoped client so RLS applies (M2).
 */
export class SupabaseStore implements Store {
  private readonly db: Client;

  constructor(db: Client) {
    this.db = db;
  }

  static fromEnv(env: NodeJS.ProcessEnv): SupabaseStore {
    const url = env.SUPABASE_URL ?? env.VITE_SUPABASE_URL;
    const key = env.SUPABASE_SERVICE_ROLE_KEY;
    if (url === undefined || url === "")
      throw new Error("missing SUPABASE_URL (or VITE_SUPABASE_URL)");
    if (key === undefined || key === "") throw new Error("missing SUPABASE_SERVICE_ROLE_KEY");
    return new SupabaseStore(
      createClient<Database>(url, key, {
        auth: { persistSession: false, autoRefreshToken: false },
      }),
    );
  }

  async insertIfNew(
    event: ScoutedEvent,
    now: Date,
    options: InsertOptions = {},
  ): Promise<number | null> {
    const payload: Json = {
      source: event.source,
      source_id: event.sourceId,
      canonical_url: event.canonicalUrl,
      dedupe_hash: event.dedupeHash,
      title: event.title,
      organiser: event.organiser,
      type: event.type,
      starts_at: event.startsAt,
      ends_at: event.endsAt,
      timezone: event.timezone,
      location_text: event.locationText,
      is_online: event.isOnline,
      scouted_city_id: event.scoutedCityId,
      access_type: event.accessType,
      register_url: event.registerUrl,
      prizes: event.prizes,
      tags: event.tags,
      unverified_fields: event.unverifiedFields,
      listing_text: event.listingText ?? null,
      origin: options.origin ?? "scout",
      added_by: options.addedBy ?? null,
      now: now.toISOString(),
    };
    const data = check(
      "insert_event_if_new",
      await this.db.rpc("insert_event_if_new", { p_event: payload }),
    );
    return z.number().nullable().parse(data);
  }

  async refreshListingText(event: ScoutedEvent): Promise<void> {
    if (event.listingText === undefined) return;
    check(
      "refresh listing text",
      await this.db
        .from("events")
        .update({ listing_text: event.listingText })
        .eq("source", event.source)
        .eq("source_id", event.sourceId)
        // Only while it can still be used: an extracted event keeps the evidence it was judged on.
        .eq("status", "pending_extraction"),
    );
  }

  async getEvent(eventId: number): Promise<StoredEvent | null> {
    const row = check(
      "get event",
      await this.db.from("events").select("*").eq("id", eventId).maybeSingle(),
    );
    return row === null ? null : toStoredEvent(row);
  }

  async eventsByStatus(status: EventStatus, limit: number): Promise<StoredEvent[]> {
    const rows = checkData(
      "events by status",
      await this.db.from("events").select("*").eq("status", status).order("id").limit(limit),
    );
    return rows.map(toStoredEvent);
  }

  async eventsPendingExtraction(now: Date, limit: number): Promise<StoredEvent[]> {
    const rows = checkData(
      "pending events",
      await this.db
        .from("events")
        .select("*")
        .eq("status", "pending_extraction")
        .or(`ends_at.is.null,ends_at.gte.${now.toISOString()}`)
        .order("updated_at")
        .order("id")
        .limit(limit),
    );
    return rows.map(toStoredEvent);
  }

  async getExtraction(url: string): Promise<CachedExtraction | null> {
    const row = check(
      "get extraction",
      await this.db.from("extractions").select("*").eq("url", url).maybeSingle(),
    );
    if (row === null) return null;
    return {
      url: row.url,
      contentHash: row.content_hash,
      model: row.model,
      rawJson: row.raw_json,
      inputTokens: row.input_tokens,
      outputTokens: row.output_tokens,
      costUsd: row.cost_usd,
    };
  }

  async saveExtraction(extraction: CachedExtraction, now: Date): Promise<void> {
    check(
      "save extraction",
      await this.db.from("extractions").upsert({
        url: extraction.url,
        content_hash: extraction.contentHash,
        model: extraction.model,
        raw_json: extraction.rawJson,
        input_tokens: extraction.inputTokens,
        output_tokens: extraction.outputTokens,
        cost_usd: extraction.costUsd,
        created_at: now.toISOString(),
      }),
    );
  }

  async applyExtraction(
    eventId: number,
    update: ExtractionUpdate,
    status: EventStatus,
    now: Date,
  ): Promise<void> {
    check(
      "apply extraction",
      await this.db
        .from("events")
        .update({
          organiser: update.organiser,
          starts_at: update.startsAt,
          ends_at: update.endsAt,
          timezone: update.timezone,
          location_text: update.locationText,
          city: update.city,
          country: update.country,
          is_online: update.isOnline,
          access_type: update.accessType,
          register_url: update.registerUrl,
          register_steps: update.registerSteps,
          apply_deadline: update.applyDeadline,
          results_date: update.resultsDate,
          cost: update.cost,
          travel_support: update.travelSupport,
          prizes: update.prizes,
          eligibility: update.eligibility,
          summary: update.summary,
          tags: update.tags,
          unverified_fields: update.unverifiedFields,
          status,
          updated_at: now.toISOString(),
        })
        .eq("id", eventId)
        .eq("status", "pending_extraction"),
    );
  }

  async deferExtraction(eventId: number, now: Date): Promise<void> {
    check(
      "defer extraction",
      await this.db
        .from("events")
        .update({ updated_at: now.toISOString() })
        .eq("id", eventId)
        .eq("status", "pending_extraction"),
    );
  }

  async failExtraction(eventId: number, maxAttempts: number, now: Date): Promise<void> {
    check(
      "fail extraction",
      await this.db.rpc("fail_extraction", {
        p_event_id: eventId,
        p_max_attempts: maxAttempts,
        p_now: now.toISOString(),
      }),
    );
  }

  async recordLlmCall(call: LlmCallRecord): Promise<void> {
    check(
      "record llm call",
      await this.db.from("llm_calls").insert({
        run_id: call.runId,
        user_id: call.userId,
        purpose: call.purpose,
        url: call.url,
        model: call.model,
        outcome: call.outcome,
        input_tokens: call.inputTokens,
        output_tokens: call.outputTokens,
        cost_usd: call.costUsd,
        at: call.at.toISOString(),
      }),
    );
  }

  async llmSpendSince(since: Date): Promise<number> {
    const data = check(
      "llm spend",
      await this.db.rpc("llm_spend_since", { p_since: since.toISOString() }),
    );
    return Number(z.union([z.number(), z.string()]).parse(data));
  }

  async startRun(now: Date): Promise<number> {
    const row = checkData(
      "start run",
      await this.db.from("runs").insert({ started_at: now.toISOString() }).select("id").single(),
    );
    return row.id;
  }

  async finishRun(runId: number, stats: RunStats, now: Date): Promise<void> {
    check(
      "finish run",
      await this.db
        .from("runs")
        .update({
          finished_at: now.toISOString(),
          items_fetched: stats.itemsFetched,
          items_new: stats.itemsNew,
          items_llm: stats.itemsLlm,
          cost_usd: stats.costUsd,
          errors: stats.errors,
        })
        .eq("id", runId),
    );
  }

  async recordSourceRun(name: string, error: string | null, now: Date): Promise<SourceHealth> {
    const rows = check(
      "record source run",
      await this.db.rpc("record_source_run", {
        p_name: name,
        p_now: now.toISOString(),
        ...(error === null ? {} : { p_error: error }),
      }),
    );
    const row = z
      .array(z.object({ consecutive_failures: z.number(), failing_since: z.string().nullable() }))
      .length(1)
      .parse(rows)[0];
    if (row === undefined) throw new Error("record source run: no row");
    return {
      consecutiveFailures: row.consecutive_failures,
      failingSince: iso(row.failing_since),
    };
  }

  async getSetting(key: string): Promise<string | null> {
    const row = check(
      "get setting",
      await this.db.from("settings").select("value").eq("key", key).maybeSingle(),
    );
    return row?.value ?? null;
  }

  async saveSetting(key: string, value: string, now: Date): Promise<void> {
    check(
      "save setting",
      await this.db.from("settings").upsert({ key, value, updated_at: now.toISOString() }),
    );
  }

  async activeCityIds(): Promise<string[]> {
    const data = check("active cities", await this.db.rpc("active_city_ids"));
    return z.array(z.string()).parse(data);
  }
}
