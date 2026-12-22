import { z } from "zod";
import { isoDate } from "../dates.js";
import type { EventType } from "../event-type.js";
import type { Http } from "../http.js";
import { canonicalUrl } from "../normalize.js";
import type { IsoDate, SourceItem } from "../types.js";
import {
  assertReadable,
  cleanText,
  feedName,
  guessType,
  priorityFirst,
  priorityRegExp,
} from "./feed.js";
import type { Source, SourceResult } from "./types.js";

/** Default cap on upcoming conferences kept per run so one dataset can't flood the LLM cap. */
const DEFAULT_MAX_ITEMS = 40;

const ONLINE_RE = /\b(online|virtual|remote)\b/i;
const CANCELLED_RE = /cancel/i;

const tagSchema = z.object({
  key: z.string().optional(),
  value: z.string(),
});

// Only the fields we use; unknown fields are ignored so schema additions upstream don't break us.
const eventSchema = z.object({
  name: z.string().min(1),
  date: z.array(z.number()).min(1),
  hyperlink: z.url({ protocol: /^https?$/ }),
  location: z.string().nullish(),
  city: z.string().nullish(),
  country: z.string().nullish(),
  scholarship: z.boolean().nullish(),
  status: z.string().nullish(),
  tags: z.array(tagSchema).default([]),
});

export type DevelopersEvent = z.infer<typeof eventSchema>;

export interface DevelopersEventsConfig {
  url: string;
  name: string;
  type?: EventType | undefined;
  /** Optional regex filtering `location`, `city`, and `country` (e.g. Europe + Online). */
  locationPattern?: string | undefined;
  /** Rows whose place matches are kept first when `maxItems` cuts the list (e.g. Greece). */
  priorityPattern?: string | undefined;
  /** Maximum upcoming items emitted per run (default 40), sorted soonest-first. */
  maxItems?: number | undefined;
}

function epochMsToIsoDate(ms: number): IsoDate | null {
  const date = new Date(ms);
  if (Number.isNaN(date.getTime())) return null;
  const year = date.getUTCFullYear();
  if (year < 1970 || year > 2999) return null;
  return isoDate(year, date.getUTCMonth() + 1, date.getUTCDate());
}

function topicTags(tags: readonly z.infer<typeof tagSchema>[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const tag of tags) {
    if (tag.key?.toLowerCase() === "language") continue;
    const value = cleanText(tag.value);
    if (value === "" || seen.has(value.toLowerCase())) continue;
    seen.add(value.toLowerCase());
    out.push(value);
  }
  return out;
}

function formatLocation(event: DevelopersEvent): string {
  const direct = cleanText(event.location ?? "");
  if (direct !== "") return direct;
  const parts = [cleanText(event.city ?? ""), cleanText(event.country ?? "")].filter(
    (part) => part !== "",
  );
  return parts.join(", ");
}

/**
 * Plain labelled facts from developers.events: extraction uses this as fallback evidence if the
 * conference's own site blocks automated fetching. Only states fields present in the JSON.
 */
export function listingText(event: DevelopersEvent, startDate: IsoDate, endDate: IsoDate): string {
  const title = cleanText(event.name);
  const location = formatLocation(event);
  const tags = topicTags(event.tags);
  const lines = [`Conference: ${title}`];
  lines.push(startDate === endDate ? `Date: ${startDate}` : `Dates: ${startDate} to ${endDate}`);
  if (location !== "") lines.push(`Location: ${location}`);
  if (tags.length > 0) lines.push(`Topics: ${tags.join(", ")}`);
  if (event.scholarship === true) lines.push("Scholarship available: yes");
  lines.push(`Conference page: ${event.hyperlink}`);
  return lines.join("\n");
}

export function toSourceItem(
  event: DevelopersEvent,
  defaultType: EventType = "conference",
): SourceItem | null {
  const startRaw = event.date[0];
  if (startRaw === undefined) return null;
  const startDate = epochMsToIsoDate(startRaw);
  if (startDate === null) return null;
  const endRaw = event.date[1] ?? startRaw;
  const endParsed = epochMsToIsoDate(endRaw);
  const endDate = endParsed !== null && endParsed >= startDate ? endParsed : startDate;

  const title = cleanText(event.name);
  if (title === "") return null;
  const location = formatLocation(event);
  const isOnline =
    ONLINE_RE.test(location) ||
    ONLINE_RE.test(event.country ?? "") ||
    (event.status ?? "").toLowerCase() === "virtualized";

  const unverified = ["access"];
  if (location === "" && !isOnline) unverified.push("location");
  const tags = topicTags(event.tags);
  // Every entry in developers.events is a developer conference; keep a matching tag so valid
  // titles like FOSDEM, EuroRust or KotlinConf aren't dropped before page extraction.
  if (!tags.some((tag) => tag.toLowerCase() === "developer")) tags.push("developer");

  return {
    source: "developers-events",
    sourceId: `${event.hyperlink}#${startDate}`,
    url: event.hyperlink,
    title,
    organiser: null,
    type: guessType(title) ?? defaultType,
    startDate,
    endDate,
    locationText: location,
    isOnline,
    accessType: null,
    registerUrl: event.hyperlink,
    prizes: null,
    tags,
    unverifiedFields: unverified,
    listingText: listingText(event, startDate, endDate),
  };
}

/**
 * Community-maintained global developer conferences dataset (`developers.events/all-events.json`).
 * Filters out cancelled and past conferences, optionally restricts by `locationPattern`, sorts
 * soonest-first, and caps output at `maxItems`.
 */
export class DevelopersEventsSource implements Source {
  readonly name: string;

  private readonly http: Http;
  private readonly config: DevelopersEventsConfig;
  private readonly now: () => Date;
  private readonly locationRe: RegExp | null;
  private readonly priorityRe: RegExp | null;
  private readonly maxItems: number;

  constructor(http: Http, config: DevelopersEventsConfig, now: () => Date) {
    this.http = http;
    this.config = config;
    this.now = now;
    this.name = feedName("developers-events", config);
    this.locationRe =
      config.locationPattern === undefined ? null : new RegExp(config.locationPattern, "i");
    this.priorityRe = priorityRegExp(config.priorityPattern);
    this.maxItems = config.maxItems ?? DEFAULT_MAX_ITEMS;
  }

  async fetch(): Promise<SourceResult> {
    let raw: unknown;
    try {
      raw = await this.http.getJson(this.config.url);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(reason.split(this.config.url).join("<feed url>"), { cause: error });
    }
    if (!Array.isArray(raw)) {
      throw new Error(`${this.name}: unexpected response shape (expected JSON array)`);
    }

    const today = this.now().toISOString().slice(0, 10);
    const warnings: string[] = [];
    const candidates: SourceItem[] = [];
    let unreadable = 0;

    for (const entry of raw) {
      const parsed = eventSchema.safeParse(entry);
      if (!parsed.success) {
        unreadable++;
        continue;
      }
      const event = parsed.data;
      if (event.status !== undefined && event.status !== null && CANCELLED_RE.test(event.status)) {
        continue;
      }
      const item = toSourceItem(event, this.config.type ?? "conference");
      if (item === null || item.startDate === null) {
        unreadable++;
        continue;
      }
      const endDate = item.endDate ?? item.startDate;
      if (endDate < today) continue;

      if (this.locationRe !== null) {
        const haystack = [event.location ?? "", event.city ?? "", event.country ?? ""].join(" ");
        if (!this.locationRe.test(haystack)) continue;
      }
      candidates.push(item);
    }

    assertReadable(raw.length, unreadable);
    if (unreadable > 0) {
      warnings.push(`${this.name}: skipped ${String(unreadable)} malformed items`);
    }

    // Soonest first so `maxItems` always keeps the nearest conferences, then deduplicate by URL.
    candidates.sort((a, b) => {
      const dateCmp = (a.startDate ?? "").localeCompare(b.startDate ?? "");
      return dateCmp !== 0 ? dateCmp : a.url.localeCompare(b.url);
    });

    const deduped: SourceItem[] = [];
    const seenUrls = new Set<string>();
    for (const item of candidates) {
      const key = canonicalUrl(item.url);
      if (seenUrls.has(key)) continue;
      seenUrls.add(key);
      deduped.push(item);
    }

    if (deduped.length > this.maxItems) {
      warnings.push(
        `${this.name}: kept the first ${String(this.maxItems)} of ${String(deduped.length)} upcoming conferences`,
      );
    }

    const items = priorityFirst(
      deduped,
      this.priorityRe,
      (item) => item.locationText,
      this.maxItems,
    );
    return { items, warnings };
  }
}
