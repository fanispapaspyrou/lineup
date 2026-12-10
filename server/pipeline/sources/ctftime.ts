import { z } from "zod";
import type { Http } from "../http.js";
import type { SourceItem } from "../types.js";
import { assertReadable, cleanText, decodeEntities } from "./feed.js";
import type { Source, SourceResult } from "./types.js";

/** CTFtime (ctftime.org): the community calendar of capture-the-flag security competitions. */
export const CTFTIME_API = "https://ctftime.org/api/v1/events/";

/** How far ahead to ask for CTFs, and the most kept per run (soonest first) so one run can't flood extraction. */
export const CTFTIME_WINDOW_DAYS = 120;
export const CTFTIME_MAX_ITEMS = 40;

const DAY_MS = 86_400_000;
/** A finals round ("CTF Finals 2026", "(Finals)"): for teams that qualified, even when listed "Open". */
const FINALS = /\bfinals\b|\(final\)|\bfinal round\b/i;
/** Description characters kept in the listing text: enough for topics, prizes and audience. */
const DESCRIPTION_CHARS = 1_500;

// Only the fields we use; unknown fields are ignored.
const eventSchema = z.object({
  id: z.number().int(),
  title: z.string(),
  url: z.string().nullish(),
  ctftime_url: z.url({ protocol: /^https?$/ }),
  start: z.iso.datetime({ offset: true }),
  finish: z.iso.datetime({ offset: true }),
  onsite: z.boolean(),
  location: z.string().nullish(),
  format: z.string().nullish(),
  restrictions: z.string().nullish(),
  participants: z.number().int().nullish(),
  prizes: z.string().nullish(),
  description: z.string().nullish(),
  organizers: z.array(z.object({ name: z.string() })).nullish(),
});

export type CtftimeEvent = z.infer<typeof eventSchema>;

/** The API's window for one run: from now to CTFTIME_WINDOW_DAYS ahead, in Unix seconds. */
export function ctftimeUrl(now: Date): string {
  const start = Math.floor(now.getTime() / 1000);
  const finish = start + CTFTIME_WINDOW_DAYS * 86_400;
  return `${CTFTIME_API}?limit=100&start=${String(start)}&finish=${String(finish)}`;
}

/** Plain text from the API's HTML-ish description and prize fields. */
function plain(text: string | null | undefined): string {
  if (text === null || text === undefined) return "";
  return cleanText(decodeEntities(text.replace(/<[^>]*>/g, " ")));
}

function httpUrl(text: string | null | undefined): string | null {
  const value = text?.trim() ?? "";
  return /^https?:\/\/\S+$/i.test(value) ? value : null;
}

/**
 * CTFtime's own facts as plain text: extraction falls back to it, as weaker evidence, when the
 * CTFtime page blocks us. Only states what the API gives.
 */
export function listingText(event: CtftimeEvent): string {
  const lines = [`CTF competition: ${cleanText(event.title)}`];
  lines.push(`Dates: ${event.start} to ${event.finish} (UTC)`);
  lines.push(
    event.onsite ? `On-site: ${plain(event.location) || "location not stated"}` : "Online",
  );
  const format = plain(event.format);
  if (format !== "") lines.push(`Format: ${format}`);
  const restrictions = plain(event.restrictions);
  if (restrictions !== "") lines.push(`Who can play: ${restrictions}`);
  const organisers = (event.organizers ?? []).map((o) => cleanText(o.name)).filter(Boolean);
  if (organisers.length > 0) lines.push(`Organisers: ${organisers.join(", ")}`);
  const official = httpUrl(event.url);
  if (official !== null) lines.push(`Official site: ${official}`);
  if (event.participants !== null && event.participants !== undefined && event.participants > 0)
    lines.push(`Teams registered on CTFtime: ${String(event.participants)}`);
  const prizes = plain(event.prizes);
  if (prizes !== "") lines.push(`Prizes: ${prizes}`);
  const description = plain(event.description);
  if (description !== "") lines.push(`About: ${description.slice(0, DESCRIPTION_CHARS)}`);
  return lines.join("\n");
}

/**
 * One CTF as a source item, or null when nobody new can join it: prequalified events and finals are
 * for teams that qualified elsewhere (their qualifiers are listed on their own). The CTFtime event page is the canonical page (server-rendered, with
 * dates, format, prizes and the official link), since many CTF sites render nothing without scripts.
 */
export function toSourceItem(event: CtftimeEvent): SourceItem | null {
  const title = cleanText(event.title);
  if (title === "") return null;
  if (/prequal/i.test(event.restrictions ?? "") || FINALS.test(title)) return null;
  const location = event.onsite ? plain(event.location) : "Online";
  const unverified = ["access"];
  if (location === "") unverified.push("location");
  const format = plain(event.format);
  const tags = ["CTF", "cybersecurity", "security", ...(format === "" ? [] : [format])];
  return {
    source: "ctftime",
    sourceId: String(event.id),
    url: event.ctftime_url,
    title,
    organiser: cleanText(event.organizers?.[0]?.name ?? "") || null,
    type: "competition",
    // CTFtime times are UTC instants; the UTC date is what its own page shows.
    startDate: event.start.slice(0, 10),
    endDate: event.finish.slice(0, 10),
    locationText: location,
    isOnline: !event.onsite,
    accessType: null,
    registerUrl: httpUrl(event.url) ?? event.ctftime_url,
    prizes: null,
    tags,
    unverifiedFields: unverified,
    listingText: listingText(event),
    // CTFtime states every time in UTC (on-site ones too), so the dates are UTC dates.
    timezone: "UTC",
  };
}

/** Upcoming CTFs from CTFtime's public API (one request per run, no key). */
export class CtftimeSource implements Source {
  readonly name = "ctftime";

  private readonly http: Http;
  private readonly now: () => Date;

  constructor(http: Http, now: () => Date) {
    this.http = http;
    this.now = now;
  }

  async fetch(): Promise<SourceResult> {
    const now = this.now();
    const raw = await this.http.getJson(ctftimeUrl(now));
    if (!Array.isArray(raw))
      throw new Error("ctftime: unexpected response shape (format changed?)");
    const warnings: string[] = [];
    const items: SourceItem[] = [];
    let unreadable = 0;
    for (const entry of raw) {
      const parsed = eventSchema.safeParse(entry);
      if (!parsed.success) {
        unreadable++;
        warnings.push("ctftime: skipped an unreadable event");
        continue;
      }
      // Already over (the API window is by start, and long CTFs can be listed late).
      if (Date.parse(parsed.data.finish) < now.getTime() - DAY_MS) continue;
      const item = toSourceItem(parsed.data);
      if (item !== null) items.push(item);
    }
    assertReadable(raw.length, unreadable);
    items.sort((a, b) => (a.startDate ?? "").localeCompare(b.startDate ?? ""));
    return { items: items.slice(0, CTFTIME_MAX_ITEMS), warnings };
  }
}
