import { calendarRefresh, listingRefresh } from "../pipeline/calendar.js";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database, Json } from "../db/database.types.js";
import { eventTypeSchema } from "../pipeline/event-type.js";
import { cityName, countryName } from "../pipeline/places.js";
import { inWindow, profileHash } from "../scoring/match.js";
import {
  type RegistrationUpdate,
  PARTICIPATIONS,
  SKILL_LEVELS,
  type EventStatus,
  type ExtractionUpdate,
  type ScoutedEvent,
  type StoredEvent,
} from "../pipeline/types.js";
import { homeById } from "../../src/shared/cities.js";
import {
  DIGEST_FREQUENCIES,
  FORMATS,
  OPPORTUNITY_TYPES,
  STAGES,
  type DigestFrequency,
  type Profile,
  type ProfileInput,
} from "../../src/shared/profile.js";
import {
  HORIZON_DAYS,
  MAX_CACHED_PROFILE_HASHES,
  type ActivityDay,
  type CachedExtraction,
  type ScorecardData,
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
  type ScoreParts,
  type ScoreQualityRow,
  type SourceHealth,
  type Store,
  type UserEventStatus,
  type UserScore,
  type UserStore,
  type WatchedSource,
} from "./store.js";

type Client = SupabaseClient<Database>;
type EventRow = Database["public"]["Tables"]["events"]["Row"];
type ProfileRow = Database["public"]["Tables"]["profiles"]["Row"];
type ScoreRow = Database["public"]["Tables"]["user_event_scores"]["Row"];
type CustomSourceRow = Database["public"]["Tables"]["custom_sources"]["Row"];

/** The events columns granted to signed-in users (migration 20261205150000). */
const PUBLIC_EVENT_COLUMNS =
  "id, source, source_id, canonical_url, title, organiser, type, starts_at, ends_at, timezone, " +
  "registration, location_text, city, country, is_online, scouted_city_id, access_type, register_url, " +
  "register_steps, apply_deadline, results_date, cost, travel_support, prizes, eligibility, " +
  "summary, tags, unverified_fields, status, origin, participation, skill_level, selectivity, " +
  "expected_size, perks, payoff, hands_on, min_age, max_age, audience";
type PublicEventRow = Omit<
  EventRow,
  | "added_by"
  | "listing_text"
  | "dedupe_hash"
  | "extract_attempts"
  | "first_seen_at"
  | "updated_at"
  | "rated_at"
>;

const statusSchema = z.enum([
  "pending_extraction",
  "ready",
  "closed",
  "rejected",
  "extraction_failed",
  "duplicate",
] satisfies EventStatus[]);
const accessSchema = z.enum(["open", "application", "invite"]).nullable();
const originSchema = z.enum(["scout", "link"]);
const participationSchema = z.enum(PARTICIPATIONS).nullable();
const skillLevelSchema = z.enum(SKILL_LEVELS).nullable();
const stageSchema = z.enum(STAGES);
const audienceSchema = z.array(stageSchema);

/** Postgres returns timestamptz as "2026-12-05 10:00:00+00"; the app uses ISO strings with Z. */
function iso(value: string | null): string | null {
  return value === null ? null : new Date(value).toISOString();
}

function toStoredEvent(row: EventRow): StoredEvent {
  return {
    ...toPublicEvent(row),
    addedBy: row.added_by,
    dedupeHash: row.dedupe_hash,
    ...(row.listing_text === null ? {} : { listingText: row.listing_text }),
    ...(row.rated_at === null ? {} : { ratedAt: new Date(row.rated_at).toISOString() }),
  };
}

function toPublicEvent(row: PublicEventRow): PublicEvent {
  return {
    id: row.id,
    ...(row.registration == null
      ? {}
      : {
          registration: z
            .enum(["open", "waitlist", "sold-out", "cancelled"])
            .parse(row.registration),
        }),
    status: statusSchema.parse(row.status),
    origin: originSchema.parse(row.origin),
    source: row.source,
    sourceId: row.source_id,
    canonicalUrl: row.canonical_url,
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
    // Rows stored before names were unified ("Athina", "USA") read the same as new ones.
    city: cityName(row.city),
    country: countryName(row.country),
    registerSteps: row.register_steps,
    applyDeadline: iso(row.apply_deadline),
    resultsDate: iso(row.results_date),
    cost: row.cost,
    travelSupport: row.travel_support,
    eligibility: row.eligibility,
    summary: row.summary,
    participation: participationSchema.parse(row.participation),
    skillLevel: skillLevelSchema.parse(row.skill_level),
    selectivity: row.selectivity,
    expectedSize: row.expected_size,
    perks: row.perks,
    payoff: row.payoff,
    handsOn: row.hands_on,
    minAge: row.min_age,
    maxAge: row.max_age,
    audience: audienceSchema.parse(row.audience),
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

const profileFields = z.object({
  stage: stageSchema.nullable(),
  opportunity_types: z.array(z.enum(OPPORTUNITY_TYPES)),
  formats: z.array(z.enum(FORMATS)),
  digest_frequency: z.enum(DIGEST_FREQUENCIES),
});

/** Null until onboarding has been saved (no hash or onboarding time yet). */
function toProfile(row: ProfileRow): Profile | null {
  if (row.profile_hash === null || row.onboarded_at === null) return null;
  const parsed = profileFields.parse(row);
  const opportunityTypes =
    parsed.opportunity_types.length > 0 ? parsed.opportunity_types : [...OPPORTUNITY_TYPES];
  // Normalize unknown/removed city ids to null ("Other / anywhere") so scoring & Settings never break.
  const cityId = row.city_id !== null && homeById(row.city_id) !== undefined ? row.city_id : null;
  const fields = {
    age: row.age,
    cityId,
    stage: parsed.stage,
    opportunityTypes,
    formats: parsed.formats,
    interests: row.interests,
    goals: row.goals ?? "",
  };
  return {
    id: row.id,
    displayName: row.display_name ?? "",
    age: row.age,
    cityId,
    stage: parsed.stage,
    opportunityTypes,
    formats: parsed.formats,
    interests: row.interests,
    goals: row.goals ?? "",
    socialUrl: row.social_url,
    showGoing: row.show_going,
    digestFrequency: parsed.digest_frequency,
    // Recomputed, not read: a new SCORING_VERSION makes every stored score stale at once.
    profileHash: profileHash(fields),
    onboardedAt: new Date(row.onboarded_at).toISOString(),
  };
}

const scoreModelSchema = z.enum(["haiku", "heuristic"]);
const digestKindSchema = z.enum(["scheduled", "manual"]);
const digestStatusSchema = z.enum(["sent", "logged", "failed"]);
const customSourceKindSchema = z.enum(["rss", "ics", "luma", "page"]);

function toCustomSource(row: CustomSourceRow): CustomSource {
  return {
    id: row.id,
    canonicalUrl: row.canonical_url,
    fetchUrl: row.fetch_url,
    kind: customSourceKindSchema.parse(row.kind),
    title: row.title,
    contentHash: row.content_hash,
    seenUrls: row.seen_urls,
    lastCheckedAt: iso(row.last_checked_at),
    consecutiveFailures: row.consecutive_failures,
    pausedAt: iso(row.paused_at),
  };
}
const userStatusSchema = z.enum(["saved", "going", "dismissed", "hidden"]);
const scorePartsSchema = z.object({
  fit: z.number().int().min(0).max(3),
  payoff: z.number().int().min(0).max(3),
  handsOn: z.number().int().min(0).max(2),
  logistics: z.number().int().min(0).max(2),
  eligible: z.boolean(),
});

function parseParts(raw: Json | null): ScoreParts | null {
  if (raw === null) return null;
  const parsed = scorePartsSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

function toUserScore(row: ScoreRow): UserScore {
  return {
    eventId: row.event_id,
    score: row.score,
    reason: row.reason,
    parts: parseParts(row.parts),
    model: scoreModelSchema.parse(row.model),
    profileHash: row.profile_hash,
    ...(row.event_hash === null ? {} : { eventHash: row.event_hash }),
    scoredAt: new Date(row.scored_at).toISOString(),
  };
}

/**
 * Ready events in the feed window: not ended (end, else start, still ahead, or undated) and
 * starting within HORIZON_DAYS. PostgREST's `or` takes one flat list, so this is the expanded form.
 */
function windowFilter(now: Date): string {
  const at = now.toISOString();
  const horizon = new Date(now.getTime() + HORIZON_DAYS * 86_400_000).toISOString();
  return [
    `and(ends_at.gte.${at},starts_at.is.null)`,
    `and(ends_at.gte.${at},starts_at.lte.${horizon})`,
    `and(ends_at.is.null,starts_at.gte.${at},starts_at.lte.${horizon})`,
    `and(ends_at.is.null,starts_at.is.null)`,
    `apply_deadline.gte.${at}`,
  ].join(",");
}

/** PostgREST returns at most max_rows (1000) per request, so the feed reads in pages. */
const PAGE_SIZE = 1000;
const MAX_PAGES = 10;

/**
 * Reads up to `maxPages` pages. With `complete`, running out of pages is an error instead of a
 * silent cut (reports whose totals must not quietly drop rows).
 */
async function readAllPages<T>(
  operation: string,
  page: (from: number, to: number) => PromiseLike<Result<T[] | null>>,
  { maxPages = MAX_PAGES, complete = false }: { maxPages?: number; complete?: boolean } = {},
): Promise<T[]> {
  const rows: T[] = [];
  for (let index = 0; index < maxPages; index++) {
    const from = index * PAGE_SIZE;
    const batch = checkData(operation, await page(from, from + PAGE_SIZE - 1));
    rows.push(...batch);
    if (batch.length < PAGE_SIZE) return rows;
  }
  if (complete) {
    throw new Error(
      `${operation}: more than ${String(maxPages * PAGE_SIZE)} rows; narrow the window`,
    );
  }
  return rows;
}

/** Scorecard reads must be complete: up to 100k rows each, then an error, never a silent cut. */
const REPORT_READ = { maxPages: 100, complete: true };
/** Event ids per `in` filter, so the request URL stays short. */
const ID_CHUNK = 200;

function env(source: NodeJS.ProcessEnv, ...names: string[]): string {
  for (const name of names) {
    const value = source[name];
    if (value !== undefined && value !== "") return value;
  }
  throw new Error(`missing ${names.join(" (or ")}${names.length > 1 ? ")" : ""}`);
}

const NO_SESSION = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };

/**
 * Production Store over Supabase Postgres. The Store methods use the service-role key (ingestion,
 * scoring, digests); forUser builds a client from the user's JWT, so RLS applies to user reads.
 */
export class SupabaseStore implements Store {
  private readonly db: Client;
  private readonly url: string;
  /** Only the API needs it (forUser); the scout CLI runs without. */
  private readonly anonKey: string | null;

  constructor(db: Client, url: string, anonKey: string | null) {
    this.db = db;
    this.url = url;
    this.anonKey = anonKey;
  }

  static fromEnv(source: NodeJS.ProcessEnv): SupabaseStore {
    const url = env(source, "SUPABASE_URL", "VITE_SUPABASE_URL");
    const key = env(source, "SUPABASE_SERVICE_ROLE_KEY");
    const anonKey = source.SUPABASE_ANON_KEY ?? source.VITE_SUPABASE_ANON_KEY ?? "";
    return new SupabaseStore(createClient<Database>(url, key, { auth: NO_SESSION }), url, anonKey);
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

  async promoteToScout(canonicalUrl: string, now: Date): Promise<void> {
    check(
      "promote link event",
      await this.db
        .from("events")
        .update({ origin: "scout", updated_at: now.toISOString() })
        .eq("canonical_url", canonicalUrl)
        .eq("origin", "link"),
    );
  }

  async refreshRegistrations(updates: RegistrationUpdate[]): Promise<void> {
    check(
      "registration refresh",
      await this.db.rpc("refresh_registrations", { p_updates: updates.map((u) => ({ ...u })) }),
    );
  }

  async refreshListingText(event: ScoutedEvent, now: Date): Promise<void> {
    if (event.listingText === undefined) return;
    if (event.source === "luma" || event.source === "ics") {
      const row = check(
        "read calendar evidence",
        await this.db
          .from("events")
          .select(
            "id, source, status, updated_at, listing_text, timezone, unverified_fields, dedupe_hash",
          )
          .eq("source", event.source)
          .eq("source_id", event.sourceId)
          .eq("origin", "scout")
          .in("status", ["pending_extraction", "ready"])
          .maybeSingle(),
      );
      if (!row) return;
      const change = calendarRefresh(
        {
          source: row.source,
          dedupeHash: row.dedupe_hash,
          timezone: row.timezone,
          unverifiedFields: row.unverified_fields,
          ...(row.listing_text === null ? {} : { listingText: row.listing_text }),
        },
        event,
      );
      if (!change) return;
      check(
        "refresh calendar times",
        await this.db
          .from("events")
          .update({
            listing_text: change.listingText,
            dedupe_hash: change.dedupeHash,
            closes_at: null,
            updated_at: now.toISOString(),
            starts_at: change.startsAt,
            ends_at: change.endsAt,
            timezone: change.timezone,
            unverified_fields: change.unverifiedFields,
          })
          .eq("id", row.id)
          .eq("status", row.status)
          .eq("updated_at", row.updated_at),
      );
      return;
    }
    const row = check(
      "read listing evidence",
      await this.db
        .from("events")
        .select(
          "id, status, updated_at, listing_text, timezone, unverified_fields, dedupe_hash, starts_at, ends_at",
        )
        .eq("source", event.source)
        .eq("source_id", event.sourceId)
        .eq("origin", "scout")
        .in("status", ["pending_extraction", "ready"])
        .maybeSingle(),
    );
    if (row === null) return;
    const change = listingRefresh(
      {
        status: statusSchema.parse(row.status),
        dedupeHash: row.dedupe_hash,
        timezone: row.timezone,
        unverifiedFields: row.unverified_fields,
        startsAt: iso(row.starts_at),
        endsAt: iso(row.ends_at),
        ...(row.listing_text === null ? {} : { listingText: row.listing_text }),
      },
      event,
    );
    if (change === null) return;
    const { dates } = change;
    check(
      "refresh listing",
      await this.db
        .from("events")
        .update({
          listing_text: change.listingText,
          ...(dates === undefined
            ? {}
            : {
                dedupe_hash: dates.dedupeHash,
                starts_at: dates.startsAt,
                ends_at: dates.endsAt,
                timezone: dates.timezone,
                apply_deadline: null,
                closes_at: null,
                unverified_fields: dates.unverifiedFields,
                // A waiting event keeps its place in the extraction queue.
                ...(row.status === "ready" ? { updated_at: now.toISOString() } : {}),
              }),
        })
        .eq("id", row.id)
        .eq("status", row.status)
        .eq("updated_at", row.updated_at),
    );
  }

  async getEvent(eventId: number): Promise<StoredEvent | null> {
    const row = check(
      "get event",
      await this.db.from("events").select("*").eq("id", eventId).maybeSingle(),
    );
    return row === null ? null : toStoredEvent(row);
  }

  async eventByUrl(canonicalUrl: string): Promise<StoredEvent | null> {
    const row = check(
      "event by url",
      await this.db.from("events").select("*").eq("canonical_url", canonicalUrl).maybeSingle(),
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
        .or("registration.is.null,registration.in.(open,waitlist)")
        .eq("origin", "scout")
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
      createdAt: new Date(row.created_at).toISOString(),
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
    options: { keepRatedAt?: boolean; closesAt?: string | null; title?: string } = {},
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
          participation: update.participation,
          skill_level: update.skillLevel,
          selectivity: update.selectivity,
          expected_size: update.expectedSize,
          perks: update.perks,
          payoff: update.payoff,
          hands_on: update.handsOn,
          ...(options.keepRatedAt === true ? {} : { rated_at: now.toISOString() }),
          ...(options.closesAt === undefined ? {} : { closes_at: options.closesAt }),
          ...(options.title === undefined ? {} : { title: options.title }),
          min_age: update.minAge,
          max_age: update.maxAge,
          audience: update.audience,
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

  async requeueForExtraction(
    eventIds: readonly number[],
    now: Date,
    options: { includeLinks?: boolean } = {},
  ): Promise<number[]> {
    if (eventIds.length === 0) return [];
    let query = this.db
      .from("events")
      .update({
        status: "pending_extraction",
        extract_attempts: 0,
        updated_at: now.toISOString(),
      })
      .in("id", [...eventIds])
      .eq("status", "ready");
    if (options.includeLinks !== true) query = query.eq("origin", "scout");
    const rows = checkData("requeue for extraction", await query.select("id"));
    return rows.map((row) => row.id);
  }

  async mergeDuplicate(dropId: number, keepId: number, now: Date): Promise<boolean> {
    return checkData(
      "merge duplicate",
      await this.db.rpc("merge_duplicate_event", {
        p_drop_id: dropId,
        p_keep_id: keepId,
        p_now: now.toISOString(),
      }),
    );
  }

  async keptCopyOf(eventId: number): Promise<StoredEvent | null> {
    const row = check(
      "kept copy",
      await this.db
        .from("events")
        .select("duplicate_of")
        .eq("id", eventId)
        .eq("status", "duplicate")
        .maybeSingle(),
    );
    return row?.duplicate_of == null ? null : this.getEvent(row.duplicate_of);
  }

  async closeExpired(now: Date): Promise<number> {
    const rows = checkData(
      "close expired",
      await this.db
        .from("events")
        .update({ status: "closed", updated_at: now.toISOString() })
        .eq("status", "ready")
        .lt("closes_at", now.toISOString())
        .select("id"),
    );
    return rows.length;
  }

  async closeEvents(eventIds: readonly number[], now: Date): Promise<number> {
    if (eventIds.length === 0) return 0;
    const rows = checkData(
      "close events",
      await this.db
        .from("events")
        .update({ status: "closed", updated_at: now.toISOString() })
        .in("id", [...eventIds])
        .eq("status", "ready")
        .eq("origin", "scout")
        .select("id"),
    );
    return rows.length;
  }

  async restoreReady(eventIds: readonly number[], now: Date): Promise<void> {
    if (eventIds.length === 0) return;
    check(
      "restore ready",
      await this.db
        .from("events")
        .update({ status: "ready", updated_at: now.toISOString() })
        .in("id", [...eventIds])
        .eq("status", "pending_extraction"),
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

  async reserveLlmCall(
    call: Omit<LlmCallRecord, "outcome" | "inputTokens" | "outputTokens">,
    limits: LlmReservationLimits,
  ): Promise<LlmReservation> {
    const rows = checkData(
      "reserve llm call",
      await this.db.rpc("reserve_llm_call", {
        p_run_id: call.runId,
        p_user_id: call.userId,
        p_purpose: call.purpose,
        p_url: call.url,
        p_model: call.model,
        p_cost_usd: call.costUsd,
        p_at: call.at.toISOString(),
        p_daily_since: limits.daily?.since.toISOString() ?? null,
        p_daily_limit: limits.daily?.limit ?? null,
        p_interactive_only: limits.daily?.interactiveOnly === true,
        p_month_since: limits.monthly?.since.toISOString() ?? null,
        p_month_budget: limits.monthly?.budgetUsd ?? null,
      }),
    );
    const row = z
      .object({
        id: z.number().nullable(),
        blocked: z.enum(["daily_cap", "budget"]).nullable(),
      })
      .array()
      .length(1)
      .parse(rows)[0];
    if (row === undefined) throw new Error("reserve llm call: no row");
    return row.id === null
      ? { ok: false, reason: row.blocked ?? "budget" }
      : { ok: true, id: row.id };
  }

  async settleLlmCall(
    reservationId: number,
    outcome: string,
    usage: { inputTokens: number; outputTokens: number },
    costUsd: number,
  ): Promise<void> {
    check(
      "settle llm call",
      await this.db
        .from("llm_calls")
        .update({
          outcome,
          input_tokens: usage.inputTokens,
          output_tokens: usage.outputTokens,
          cost_usd: costUsd,
        })
        .eq("id", reservationId)
        .eq("outcome", "reserved"),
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

  async takeFirecrawlQuota(
    monthKey: string,
    monthLimit: number,
    now: Date,
    userQuota?: { key: string; limit: number },
  ): Promise<{ allowed: boolean; cap: "month" | "user" | null; monthCount: number }> {
    const rows = check(
      "take firecrawl quota",
      await this.db.rpc("take_firecrawl_quota", {
        p_month_key: monthKey,
        p_month_limit: monthLimit,
        p_now: now.toISOString(),
        ...(userQuota === undefined
          ? {}
          : { p_user_key: userQuota.key, p_user_limit: userQuota.limit }),
      }),
    );
    const row = z
      .array(
        z.object({
          allowed: z.boolean(),
          cap: z.enum(["month", "user"]).nullable(),
          month_count: z.number(),
        }),
      )
      .length(1)
      .parse(rows)[0];
    if (row === undefined) throw new Error("take firecrawl quota: no row");
    return { allowed: row.allowed, cap: row.cap, monthCount: row.month_count };
  }

  async activeCityIds(): Promise<string[]> {
    const data = check("active cities", await this.db.rpc("active_city_ids"));
    return z.array(z.string()).parse(data);
  }

  forUser(userId: string, accessToken: string): UserStore {
    if (this.anonKey === null)
      throw new Error("missing SUPABASE_ANON_KEY (or VITE_SUPABASE_ANON_KEY)");
    const db = createClient<Database>(this.url, this.anonKey, {
      auth: NO_SESSION,
      global: { headers: { Authorization: `Bearer ${accessToken}` } },
    });
    return new SupabaseUserStore(db, userId);
  }

  async getProfile(userId: string): Promise<Profile | null> {
    const row = check(
      "get profile",
      await this.db.from("profiles").select("*").eq("id", userId).maybeSingle(),
    );
    return row === null ? null : toProfile(row);
  }

  async onboardedUserIds(): Promise<string[]> {
    const rows = checkData(
      "onboarded users",
      await this.db.from("profiles").select("id").not("onboarded_at", "is", null),
    );
    return rows.map((row) => row.id);
  }

  async readyEvents(now: Date): Promise<StoredEvent[]> {
    const rows = await readAllPages("ready events", (from, to) =>
      this.db
        .from("events")
        .select("*")
        .eq("status", "ready")
        .or(windowFilter(now))
        .order("id")
        .range(from, to),
    );
    return rows.map(toStoredEvent).filter((event) => inWindow(event, now));
  }

  async scoresFor(userId: string): Promise<UserScore[]> {
    return readScores(this.db, userId);
  }

  async statusesFor(userId: string): Promise<Map<number, UserEventStatus>> {
    return readStatuses(this.db, userId);
  }

  async saveScores(userId: string, scores: readonly UserScore[]): Promise<void> {
    if (scores.length === 0) return;
    check(
      "save scores",
      await this.db.from("user_event_scores").upsert(
        scores.map((score) => ({
          user_id: userId,
          event_id: score.eventId,
          score: score.score,
          reason: score.reason,
          parts:
            score.parts === undefined || score.parts === null
              ? null
              : {
                  fit: score.parts.fit,
                  payoff: score.parts.payoff,
                  handsOn: score.parts.handsOn,
                  logistics: score.parts.logistics,
                  eligible: score.parts.eligible,
                },
          model: score.model,
          profile_hash: score.profileHash,
          event_hash: score.eventHash ?? null,
          scored_at: score.scoredAt,
        })),
        { onConflict: "user_id,event_id,profile_hash" },
      ),
    );
    check(
      "prune user scores",
      await this.db.rpc("prune_user_scores", {
        p_user_id: userId,
        p_keep: MAX_CACHED_PROFILE_HASHES,
      }),
    );
  }

  async addUserLink(
    userId: string,
    eventId: number,
    now: Date,
    options: { viaSource?: boolean } = {},
  ): Promise<void> {
    const viaSource = options.viaSource === true;
    check(
      "add user link",
      await this.db.from("user_links").upsert(
        {
          user_id: userId,
          event_id: eventId,
          added_at: now.toISOString(),
          via_source: viaSource,
        },
        viaSource
          ? { onConflict: "user_id,event_id", ignoreDuplicates: true }
          : { onConflict: "user_id,event_id" },
      ),
    );
  }

  linkEventIdsFor(userId: string): Promise<Set<number>> {
    return readLinks(this.db, userId, false);
  }

  sourceEventIdsFor(userId: string): Promise<Set<number>> {
    return readLinks(this.db, userId, true);
  }

  async userEmail(userId: string): Promise<string | null> {
    const { data, error } = await this.db.auth.admin.getUserById(userId);
    if (error !== null) {
      // An unknown id is a 404 from GoTrue; anything else is a real failure.
      if (error.status === 404) return null;
      throw new Error(`user email: ${error.message}`);
    }
    return data.user.email ?? null;
  }

  async recordActivity(userId: string, day: string): Promise<void> {
    check(
      "record activity",
      await this.db
        .from("user_activity")
        .upsert({ user_id: userId, day }, { onConflict: "user_id,day", ignoreDuplicates: true }),
    );
  }

  async scorecardSince(since: Date): Promise<ScorecardData> {
    const at = since.toISOString();
    const events = await readAllPages(
      "read scorecard events",
      (from, to) =>
        this.db
          .from("events")
          .select("id, source, canonical_url, status, unverified_fields, starts_at, ends_at")
          .eq("origin", "scout")
          .gte("first_seen_at", at)
          .order("id")
          .range(from, to),
      REPORT_READ,
    );
    const ids = events.map((row) => row.id);
    const statuses: { event_id: number; status: string }[] = [];
    for (let start = 0; start < ids.length; start += ID_CHUNK) {
      const chunk = ids.slice(start, start + ID_CHUNK);
      statuses.push(
        ...(await readAllPages(
          "read scorecard statuses",
          (from, to) =>
            this.db
              .from("user_event_status")
              .select("event_id, status")
              .in("event_id", chunk)
              .order("event_id")
              .order("user_id")
              .range(from, to),
          REPORT_READ,
        )),
      );
    }
    const calls = await readAllPages(
      "read scorecard calls",
      (from, to) =>
        this.db
          .from("llm_calls")
          .select("url, cost_usd")
          .in("purpose", ["extract", "escalate"])
          .gte("at", at)
          .order("id")
          .range(from, to),
      REPORT_READ,
    );
    const health = checkData(
      "read source health",
      await this.db
        .from("source_health")
        .select("name, consecutive_failures, failing_since, last_error"),
    );
    return {
      events: events.map((row) => ({
        id: row.id,
        source: row.source,
        startsAt: iso(row.starts_at),
        endsAt: iso(row.ends_at),
        canonicalUrl: row.canonical_url,
        status: statusSchema.parse(row.status),
        unverifiedFields: row.unverified_fields,
      })),
      statuses: statuses.map((row) => ({
        eventId: row.event_id,
        status: userStatusSchema.parse(row.status),
      })),
      extractionCalls: calls.map((row) => ({ url: row.url, costUsd: row.cost_usd })),
      health: health.map((row) => ({
        name: row.name,
        consecutiveFailures: row.consecutive_failures,
        failingSince: iso(row.failing_since),
        lastError: row.last_error,
      })),
    };
  }

  async activitySince(sinceDay: string): Promise<ActivityDay[]> {
    // PostgREST caps a response at 1,000 rows: page through in a stable order.
    const PAGE = 1000;
    const rows: ActivityDay[] = [];
    for (let from = 0; ; from += PAGE) {
      const page = checkData(
        "read activity",
        await this.db
          .from("user_activity")
          .select("user_id, day")
          .gte("day", sinceDay)
          .order("day", { ascending: true })
          .order("user_id", { ascending: true })
          .range(from, from + PAGE - 1),
      );
      rows.push(...page.map((row) => ({ userId: row.user_id, day: row.day })));
      if (page.length < PAGE) return rows;
    }
  }

  async recommendationStats(since: Date) {
    return checkData(
      "recommendation stats",
      await this.db.rpc("recommendation_stats", { p_since: since.toISOString() }).single(),
    );
  }

  async scoreQualitySince(since: Date): Promise<ScoreQualityRow[]> {
    const rows = checkData(
      "score quality stats",
      await this.db.rpc("score_quality_since", { p_since: since.toISOString() }),
    );
    return rows.map((row) => ({
      userId: row.user_id,
      eventId: row.event_id,
      score: row.score,
      scoredAt: new Date(row.scored_at).toISOString(),
      status: row.status === null ? null : userStatusSchema.parse(row.status),
    }));
  }

  async digestsSince(userId: string, since: Date): Promise<DigestRecord[]> {
    const rows = checkData(
      "read digests",
      await this.db
        .from("digests")
        .select("kind, event_ids, resend_id, status, sent_at")
        .eq("user_id", userId)
        .gte("sent_at", since.toISOString())
        .order("sent_at", { ascending: false }),
    );
    return rows.map((row) => ({
      kind: digestKindSchema.parse(row.kind),
      eventIds: row.event_ids,
      resendId: row.resend_id,
      status: digestStatusSchema.parse(row.status),
      sentAt: new Date(row.sent_at).toISOString(),
    }));
  }

  async recordDigest(
    userId: string,
    digest: Omit<DigestRecord, "sentAt">,
    now: Date,
  ): Promise<void> {
    check(
      "record digest",
      await this.db.from("digests").insert({
        user_id: userId,
        kind: digest.kind,
        event_ids: digest.eventIds,
        resend_id: digest.resendId,
        status: digest.status,
        sent_at: now.toISOString(),
      }),
    );
    if (digest.status !== "failed") {
      // Informational only (the digests rows drive timing): never fail a delivered digest on it.
      const { error } = await this.db
        .from("profiles")
        .update({ last_digest_at: now.toISOString() })
        .eq("id", userId);
      if (error !== null) console.error(`last digest time: ${error.message}`);
    }
  }

  async setDigestFrequency(userId: string, frequency: DigestFrequency): Promise<void> {
    check(
      "set digest frequency",
      await this.db.from("profiles").update({ digest_frequency: frequency }).eq("id", userId),
    );
  }

  async llmCallsSince(
    userId: string,
    purpose: LlmPurpose,
    since: Date,
    options: { interactiveOnly?: boolean } = {},
  ): Promise<number> {
    let query = this.db
      .from("llm_calls")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("purpose", purpose)
      .gte("at", since.toISOString());
    if (options.interactiveOnly === true) query = query.is("run_id", null);
    const result = await query;
    check("count llm calls", result);
    return result.count ?? 0;
  }

  async customSourceByUrl(canonicalUrl: string): Promise<CustomSource | null> {
    const row = check(
      "custom source by url",
      await this.db
        .from("custom_sources")
        .select("*")
        .eq("canonical_url", canonicalUrl)
        .maybeSingle(),
    );
    return row === null ? null : toCustomSource(row);
  }

  async upsertCustomSource(input: CustomSourceInput, now: Date): Promise<CustomSource> {
    const at = now.toISOString();
    const row = checkData(
      "upsert custom source",
      await this.db
        .from("custom_sources")
        .upsert(
          {
            canonical_url: input.canonicalUrl,
            fetch_url: input.fetchUrl,
            kind: input.kind,
            title: input.title,
            content_hash: input.contentHash,
            seen_urls: input.seenUrls,
            last_checked_at: input.lastCheckedAt.toISOString(),
            consecutive_failures: 0,
            paused_at: null,
            updated_at: at,
          },
          { onConflict: "canonical_url" },
        )
        .select("*")
        .single(),
    );
    return toCustomSource(row);
  }

  async addUserSource(
    userId: string,
    sourceId: number,
    now: Date,
  ): Promise<"added" | "exists" | "limit_reached"> {
    const result = await this.db
      .from("user_sources")
      .upsert(
        { user_id: userId, source_id: sourceId, added_at: now.toISOString() },
        { onConflict: "user_id,source_id", ignoreDuplicates: true },
      )
      .select("source_id");
    if (result.error !== null) {
      if (
        result.error.code === "P0001" &&
        result.error.message.includes("max_user_sources_reached")
      ) {
        return "limit_reached";
      }
      throw new Error(`add user source: ${result.error.message}`);
    }
    return result.data.length > 0 ? "added" : "exists";
  }

  async activeCustomSources(): Promise<CustomSource[]> {
    const links = checkData(
      "watched source ids",
      await this.db.from("user_sources").select("source_id"),
    );
    const ids = [...new Set(links.map((row) => row.source_id))];
    if (ids.length === 0) return [];
    const rows = checkData(
      "active custom sources",
      await this.db
        .from("custom_sources")
        .select("*")
        .in("id", ids)
        .is("paused_at", null)
        .order("id"),
    );
    return rows.map(toCustomSource);
  }

  async userIdsWatchingSource(sourceId: number): Promise<string[]> {
    const rows = checkData(
      "users watching source",
      await this.db.from("user_sources").select("user_id").eq("source_id", sourceId),
    );
    return rows.map((row) => row.user_id);
  }

  async updateCustomSourceScan(
    sourceId: number,
    update: CustomSourceScanUpdate,
    now: Date,
  ): Promise<void> {
    check(
      "update custom source scan",
      await this.db
        .from("custom_sources")
        .update({
          content_hash: update.contentHash,
          seen_urls: update.seenUrls,
          last_checked_at: update.lastCheckedAt.toISOString(),
          consecutive_failures: update.consecutiveFailures,
          paused_at: update.pausedAt === null ? null : update.pausedAt.toISOString(),
          updated_at: now.toISOString(),
        })
        .eq("id", sourceId),
    );
  }
}

async function readLinks(db: Client, userId: string, viaSource: boolean): Promise<Set<number>> {
  const rows = checkData(
    "user links",
    await db
      .from("user_links")
      .select("event_id")
      .eq("user_id", userId)
      .eq("via_source", viaSource),
  );
  return new Set(rows.map((row) => row.event_id));
}

async function readScores(db: Client, userId: string): Promise<UserScore[]> {
  const rows = await readAllPages("read scores", (from, to) =>
    db
      .from("user_event_scores")
      .select("*")
      .eq("user_id", userId)
      .order("event_id")
      .order("profile_hash")
      .range(from, to),
  );
  return rows.map(toUserScore);
}

async function readStatuses(db: Client, userId: string): Promise<Map<number, UserEventStatus>> {
  const rows = checkData(
    "read statuses",
    await db.from("user_event_status").select("event_id, status").eq("user_id", userId),
  );
  return new Map(rows.map((row) => [row.event_id, userStatusSchema.parse(row.status)]));
}

/** One user's reads and writes through a client carrying their JWT: RLS enforces ownership. */
class SupabaseUserStore implements UserStore {
  readonly userId: string;
  private readonly db: Client;

  constructor(db: Client, userId: string) {
    this.db = db;
    this.userId = userId;
  }

  async getProfile(): Promise<Profile | null> {
    const row = check(
      "get own profile",
      await this.db.from("profiles").select("*").eq("id", this.userId).maybeSingle(),
    );
    return row === null ? null : toProfile(row);
  }

  async saveProfile(input: ProfileInput, profileHash: string, now: Date): Promise<Profile> {
    const existing = check(
      "read onboarding time",
      await this.db.from("profiles").select("onboarded_at").eq("id", this.userId).maybeSingle(),
    );
    const at = now.toISOString();
    const row = checkData(
      "save profile",
      await this.db
        .from("profiles")
        .upsert({
          id: this.userId,
          display_name: input.displayName,
          age: input.age,
          city_id: input.cityId,
          stage: input.stage,
          opportunity_types: input.opportunityTypes,
          formats: input.formats,
          interests: input.interests,
          goals: input.goals,
          social_url: input.socialUrl,
          show_going: input.showGoing,
          digest_frequency: input.digestFrequency,
          profile_hash: profileHash,
          onboarded_at: existing?.onboarded_at ?? at,
          updated_at: at,
        })
        .select("*")
        .single(),
    );
    const profile = toProfile(row);
    if (profile === null) throw new Error("save profile: row is not onboarded");
    return profile;
  }

  async readyEvents(now: Date): Promise<PublicEvent[]> {
    const rows = await readAllPages("ready events (user)", (from, to) =>
      this.db
        .from("events")
        .select(PUBLIC_EVENT_COLUMNS)
        .eq("status", "ready")
        .or(windowFilter(now))
        .order("id")
        .range(from, to)
        .overrideTypes<PublicEventRow[], { merge: false }>(),
    );
    return rows.map(toPublicEvent).filter((event) => inWindow(event, now));
  }

  async recordRecommendations(seen: number[], opened: number[]): Promise<void> {
    check(
      "record recommendations",
      await this.db.rpc("record_recommendations", { p_seen: seen, p_opened: opened }),
    );
  }

  scores(): Promise<UserScore[]> {
    return readScores(this.db, this.userId);
  }

  statuses(): Promise<Map<number, UserEventStatus>> {
    return readStatuses(this.db, this.userId);
  }

  async setStatus(eventId: number, status: UserEventStatus | null, now: Date): Promise<boolean> {
    // RLS on events lets the user see ready events only.
    const visible = check(
      "find event for status",
      await this.db
        .from("events")
        .select("id")
        .eq("id", eventId)
        .eq("status", "ready")
        .maybeSingle(),
    );
    if (visible === null) return false;
    if (status === null) {
      check(
        "clear status",
        await this.db
          .from("user_event_status")
          .delete()
          .eq("user_id", this.userId)
          .eq("event_id", eventId),
      );
    } else {
      check(
        "set status",
        await this.db.from("user_event_status").upsert({
          user_id: this.userId,
          event_id: eventId,
          status,
          updated_at: now.toISOString(),
        }),
      );
    }
    return true;
  }

  async clearDismissed(now: Date): Promise<number> {
    const rows = checkData(
      "clear dismissed",
      await this.db
        .from("user_event_status")
        .update({ status: "hidden", updated_at: now.toISOString() })
        .eq("user_id", this.userId)
        .eq("status", "dismissed")
        .select("event_id"),
    );
    return rows.length;
  }

  async goingCounts(eventIds: readonly number[]): Promise<Map<number, number>> {
    if (eventIds.length === 0) return new Map();
    const rows = checkData(
      "going counts",
      await this.db.rpc("event_going_counts", { p_event_ids: [...new Set(eventIds)] }),
    );
    return new Map(rows.map((row) => [row.event_id, row.going]));
  }

  async goers(eventId: number): Promise<Goer[]> {
    const rows = checkData("goers", await this.db.rpc("event_goers", { p_event_id: eventId }));
    return rows.map((row) => ({ displayName: row.display_name, socialUrl: row.social_url }));
  }

  linkEventIds(): Promise<Set<number>> {
    return readLinks(this.db, this.userId, false);
  }

  sourceEventIds(): Promise<Set<number>> {
    return readLinks(this.db, this.userId, true);
  }

  async watchedSources(): Promise<WatchedSource[]> {
    const links = checkData(
      "read user sources",
      await this.db
        .from("user_sources")
        .select("source_id, added_at")
        .eq("user_id", this.userId)
        .order("added_at", { ascending: false }),
    );
    if (links.length === 0) return [];
    const ids = links.map((link) => link.source_id);
    const sources = checkData(
      "read watched custom sources",
      await this.db.from("custom_sources").select("*").in("id", ids),
    );
    const byId = new Map(sources.map((row) => [row.id, toCustomSource(row)]));
    const out: WatchedSource[] = [];
    for (const link of links) {
      const source = byId.get(link.source_id);
      if (source === undefined) continue;
      out.push({
        id: source.id,
        url: source.fetchUrl,
        kind: source.kind,
        title: source.title,
        lastCheckedAt: source.lastCheckedAt,
        pausedAt: source.pausedAt,
        addedAt: new Date(link.added_at).toISOString(),
      });
    }
    return out;
  }

  async removeUserSource(sourceId: number): Promise<boolean> {
    const rows = checkData(
      "remove user source",
      await this.db
        .from("user_sources")
        .delete()
        .eq("user_id", this.userId)
        .eq("source_id", sourceId)
        .select("source_id"),
    );
    return rows.length > 0;
  }
}
