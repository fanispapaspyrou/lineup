import { parse, YAMLError } from "yaml";
import { z } from "zod";
import { isoDate } from "../dates.js";
import type { EventType } from "../event-type.js";
import type { Http } from "../http.js";
import { canonicalUrl } from "../normalize.js";
import type { IsoDate, SourceItem } from "../types.js";
import { assertReadable, cleanText, feedName, fetchFeed, guessType } from "./feed.js";
import type { Source, SourceResult } from "./types.js";

const DEFAULT_MAX_ITEMS = 40;
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const ONLINE_ONLY_RE = /^(online|virtual|remote)\b/i;
const PLACEHOLDER_RE = /^(tba|tbd|n\/a|none|unknown|-)$/i;

function parseCalendarDate(value: string): IsoDate | null {
  const match = ISO_DATE_RE.exec(value);
  if (match === null) return null;
  return isoDate(Number(match[1]), Number(match[2]), Number(match[3]));
}

const isoDateString = z
  .string()
  .refine((value) => parseCalendarDate(value) !== null, "invalid calendar date");

// Only the fields we use; extra fields (coordinates, images, etc.) are ignored.
const schoolSchema = z.object({
  id: z.string().trim().min(1).nullish(),
  title: z.string().trim().min(1),
  full_name: z.string().trim().nullish(),
  link: z.url({ protocol: /^https?$/ }),
  start: isoDateString,
  end: isoDateString.nullish(),
  deadline: z.union([z.string(), z.number()]).nullish(),
  timezone: z.string().trim().nullish(),
  place: z.string().trim().nullish(),
  date: z.string().trim().nullish(),
  sub: z.union([z.array(z.string()), z.string()]).nullish(),
  description: z.string().trim().nullish(),
  note: z.string().trim().nullish(),
});

export type MlssSchool = z.infer<typeof schoolSchema>;

export interface AwesomeMlssConfig {
  url: string;
  name: string;
  type?: EventType | undefined;
  /** Maximum upcoming schools emitted per run (default 40), sorted soonest-first. */
  maxItems?: number | undefined;
}

function validTimezone(zone: string | null | undefined): string | undefined {
  if (zone === undefined || zone === null || zone === "") return undefined;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
    return zone;
  } catch {
    return undefined;
  }
}

function schoolTags(sub: MlssSchool["sub"]): string[] {
  const raw = sub === undefined || sub === null ? [] : Array.isArray(sub) ? sub : [sub];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const tag of raw) {
    const cleaned = cleanText(tag);
    if (cleaned === "" || seen.has(cleaned.toLowerCase())) continue;
    seen.add(cleaned.toLowerCase());
    out.push(cleaned);
  }
  return out;
}

function cleanPlace(raw: string | null | undefined): string {
  const place = cleanText(raw ?? "");
  return PLACEHOLDER_RE.test(place) ? "" : place;
}

/**
 * Plain labelled facts from awesome-mlss: fallback evidence when a school's own site blocks
 * scraping or has thin copy. Omits placeholder values ("TBA") so nothing gets misread.
 */
export function listingText(school: MlssSchool, endDate?: IsoDate): string {
  const title = cleanText(school.full_name || school.title);
  const lines = [`Summer School: ${title}`];
  const dateDisplay = cleanText(school.date ?? "");
  const effectiveEnd =
    endDate ??
    (school.end !== undefined && school.end !== null && school.end >= school.start
      ? school.end
      : school.start);
  if (dateDisplay !== "") {
    lines.push(`Dates: ${dateDisplay}`);
  } else {
    lines.push(
      effectiveEnd !== school.start
        ? `Dates: ${school.start} to ${effectiveEnd}`
        : `Date: ${school.start}`,
    );
  }
  const deadline = cleanText(
    school.deadline === undefined || school.deadline === null ? "" : String(school.deadline),
  );
  if (deadline !== "" && !PLACEHOLDER_RE.test(deadline)) {
    lines.push(`Application deadline: ${deadline}`);
  }
  const place = cleanPlace(school.place);
  if (place !== "") lines.push(`Location: ${place}`);
  const tags = schoolTags(school.sub);
  if (tags.length > 0) lines.push(`Topics: ${tags.join(", ")}`);
  const description = cleanText(school.description ?? "");
  if (description !== "") lines.push(`Description: ${description}`);
  const note = cleanText(school.note ?? "");
  if (note !== "") lines.push(`Notes: ${note}`);
  lines.push(`Website: ${school.link}`);
  return lines.join("\n");
}

export function toSourceItem(
  school: MlssSchool,
  defaultType: EventType = "summer_school",
): SourceItem {
  const title = cleanText(school.full_name || school.title);
  const startDate: IsoDate = school.start;
  const endDate: IsoDate =
    school.end !== undefined && school.end !== null && school.end >= startDate
      ? school.end
      : startDate;
  const location = cleanPlace(school.place);
  const isOnline = ONLINE_ONLY_RE.test(location);
  const tz = validTimezone(school.timezone);
  const unverified = ["access"];
  if (location === "" && !isOnline) unverified.push("location");

  return {
    source: "awesome-mlss",
    sourceId: school.id ?? school.link,
    url: school.link,
    title,
    organiser: null,
    type: guessType(title) ?? defaultType,
    startDate,
    endDate,
    locationText: location,
    isOnline,
    accessType: "application",
    registerUrl: school.link,
    prizes: null,
    tags: schoolTags(school.sub),
    unverifiedFields: unverified,
    listingText: listingText(school, endDate),
    ...(tz === undefined ? {} : { timezone: tz }),
  };
}

/**
 * Community-curated Machine Learning Summer Schools dataset (`awesome-mlss` `summerschools.yml`).
 * Keeps only upcoming schools, sorted soonest-first, with structured dates, timezones and notes.
 */
export class AwesomeMlssSource implements Source {
  readonly name: string;

  private readonly http: Http;
  private readonly config: AwesomeMlssConfig;
  private readonly now: () => Date;
  private readonly maxItems: number;

  constructor(http: Http, config: AwesomeMlssConfig, now: () => Date) {
    this.http = http;
    this.config = config;
    this.now = now;
    this.name = feedName("awesome-mlss", config);
    this.maxItems = config.maxItems ?? DEFAULT_MAX_ITEMS;
  }

  async fetch(): Promise<SourceResult> {
    const text = await fetchFeed(this.http, this.config.url);
    let raw: unknown;
    try {
      raw = parse(text);
    } catch (error) {
      if (error instanceof YAMLError) {
        throw new Error(`${this.name}: invalid YAML (${error.code})`, { cause: error });
      }
      throw error;
    }
    if (!Array.isArray(raw)) {
      throw new Error(`${this.name}: unexpected YAML shape (expected list)`);
    }

    const today = this.now().toISOString().slice(0, 10);
    const warnings: string[] = [];
    const candidates: SourceItem[] = [];
    let unreadable = 0;

    for (const entry of raw) {
      const parsed = schoolSchema.safeParse(entry);
      if (!parsed.success) {
        unreadable++;
        continue;
      }
      const item = toSourceItem(parsed.data, this.config.type ?? "summer_school");
      const endDate = item.endDate ?? item.startDate ?? "";
      if (endDate < today) continue;
      candidates.push(item);
    }

    assertReadable(raw.length, unreadable);
    if (unreadable > 0) {
      warnings.push(`${this.name}: skipped ${String(unreadable)} malformed entries`);
    }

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
        `${this.name}: kept the first ${String(this.maxItems)} of ${String(deduped.length)} upcoming schools`,
      );
    }

    return { items: deduped.slice(0, this.maxItems), warnings };
  }
}
