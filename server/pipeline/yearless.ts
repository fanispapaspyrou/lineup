import { isoDate } from "./dates.js";
import { foldText } from "./normalize.js";
import type { IsoDate } from "./types.js";

/**
 * Dates quoted without a year ("12 March"). The year comes from what the page itself says first
 * (a weekday next to the date, the event's own date for a deadline, when the page was published or
 * last updated, a year in the event's title or URL, the year the model read when the page names it);
 * only then from today, and never by blindly rolling a past date into next year: that would bring
 * last year's event pages back as upcoming.
 */

/** A year-less date may roll into next year only this close ahead (late Nov/Dec into Jan/Feb). */
export const ROLLOVER_DAYS = 75;

/** A deadline read against the event's last day (an end against its start) is at most this far off. */
const RELATED_DAYS = 183;

const DAY_MS = 86_400_000;

/** Weekday names (folded) by JavaScript day number, English and Greek. */
const WEEKDAYS: readonly (readonly string[])[] = [
  ["sunday", "sun", "κυριακη"],
  ["monday", "mon", "δευτερα"],
  ["tuesday", "tue", "tues", "τριτη"],
  ["wednesday", "wed", "τεταρτη"],
  ["thursday", "thu", "thur", "thurs", "πεμπτη"],
  ["friday", "fri", "παρασκευη"],
  ["saturday", "sat", "σαββατο"],
];
const WEEKDAY_OF = new Map(WEEKDAYS.flatMap((names, day) => names.map((name) => [name, day])));
const MONTH_WORD = String.raw`(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*`;
const WEEKDAY_WORD = [...WEEKDAY_OF.keys()].sort((a, b) => b.length - a.length).join("|");
/** "Tuesday 18 October", "Tue 18", "Tuesday October 18", "Κυριακη 20 Δεκεμβριου" (folded). */
const WEEKDAY_DATE = new RegExp(
  String.raw`(?:^|\s)(${WEEKDAY_WORD})\s+(?:${MONTH_WORD}\s+)?(\d{1,2})(?!\d)`,
  "g",
);

/** A weekday ending a weekday range ("sat sun 7 8 march", "saturday and sunday 7 8"). */
const RANGE_END = new RegExp(
  String.raw`(?:^|\s)(?:${WEEKDAY_WORD})(?:\s+(?:and|to|till?|until|or|και|εως))?\s*$`,
);

/**
 * The weekday a quote names right next to this day of the month, if any. A weekday that ends a
 * weekday range ("Sat–Sun 7–8 March") belongs to the range's last day, not to the number after it,
 * so it isn't read.
 */
export function quotedWeekday(quote: string, day: number): number | null {
  const folded = foldText(quote);
  for (const match of folded.matchAll(WEEKDAY_DATE)) {
    if (RANGE_END.test(folded.slice(0, match.index))) continue;
    if (Number(match[2]) === day) return WEEKDAY_OF.get(match[1] ?? "") ?? null;
  }
  return null;
}

const STAMP_LABEL = String.raw`(?:last\s+updated|last\s+modified|updated(?:\s+on)?|published(?:\s+on)?|posted(?:\s+on)?|τελευταια\s+ενημερωση|ενημερωθηκε|δημοσιευθηκε|δημοσιευση|ημερομηνια\s+δημοσιευσης)`;
/** A labelled date in folded text: "τελευταια ενημερωση 24 10 2022", "published on 2022 10 24". */
const STAMP_NUMERIC = new RegExp(
  String.raw`${STAMP_LABEL}\s+(?:(\d{1,2})\s+(\d{1,2})\s+(\d{4})|(\d{4})\s+(\d{1,2})\s+(\d{1,2}))(?!\d)`,
  "g",
);
/** "updated 24 October 2022", "published October 24 2022" (folded). */
const STAMP_WORDS = new RegExp(
  String.raw`${STAMP_LABEL}\s+(?:(\d{1,2})\s+(${MONTH_WORD})|(${MONTH_WORD})\s+(\d{1,2}))\s+(\d{4})(?!\d)`,
  "g",
);
/**
 * JSON-LD publication stamps (raw text: "datePublished":"2022-10-24T…"). Not `uploadDate` (an
 * embedded video, often last edition's recap) or `dateCreated` (when a reused page was first made).
 */
const JSON_LD_STAMP = /"(?:datePublished|dateModified)"\s*:\s*"(\d{4})-(\d{2})-(\d{2})/g;

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

function monthNumber(word: string): number | null {
  const index = MONTHS.indexOf(word.slice(0, 3));
  return index === -1 ? null : index + 1;
}

/** Day/month order: European unless only the US order makes a real date. */
function dayMonth(first: number, second: number, year: number): IsoDate | null {
  return isoDate(year, second, first) ?? isoDate(year, first, second);
}

/**
 * When the page says it was published or last updated, latest first wins: JSON-LD stamps, labelled
 * dates in the text ("Last updated: 24-10-2022", "Τελευταία ενημέρωση"), and `extra` (the page's
 * meta tags). Stamps after today are ignored.
 */
export function pageStamp(text: string, now: Date, extra: readonly IsoDate[] = []): IsoDate | null {
  const found: IsoDate[] = [...extra];
  for (const match of text.matchAll(JSON_LD_STAMP)) {
    const date = isoDate(Number(match[1]), Number(match[2]), Number(match[3]));
    if (date !== null) found.push(date);
  }
  const folded = foldText(text);
  for (const match of folded.matchAll(STAMP_NUMERIC)) {
    const date =
      match[3] !== undefined
        ? dayMonth(Number(match[1]), Number(match[2]), Number(match[3]))
        : isoDate(Number(match[4]), Number(match[5]), Number(match[6]));
    if (date !== null) found.push(date);
  }
  for (const match of folded.matchAll(STAMP_WORDS)) {
    const month = monthNumber(match[2] ?? match[3] ?? "");
    const day = Number(match[1] ?? match[4]);
    const date = month === null ? null : isoDate(Number(match[5]), month, day);
    if (date !== null) found.push(date);
  }
  const today = now.toISOString().slice(0, 10);
  const past = found.filter((date) => date <= today).sort();
  return past.at(-1) ?? null;
}

/**
 * The one year a text names as a whole word (an event title or URL); null for none or several. A
 * blog permalink's date path ("/2026/11/ai-workshop/") is when the post was written, not the
 * event's year, so it doesn't count.
 */
export function singleYear(text: string): number | null {
  const withoutPermalinks = text.replace(/\/20\d{2}\/\d{1,2}(?:\/\d{1,2})?(?=\/)/g, "/");
  const years = [
    ...new Set([...withoutPermalinks.matchAll(/(?<!\d)20\d{2}(?!\d)/g)].map((m) => m[0])),
  ];
  return years.length === 1 ? Number(years[0]) : null;
}

export interface YearSignals {
  /** The quote the date came from (its weekday, if it names one next to the day). */
  quote: string;
  /** When the page was published or last updated (pageStamp). */
  stamp: IsoDate | null;
  /** The single year the event's title or URL names. */
  eventYear: number | null;
  /** For a deadline: the event's last day, which the deadline can't come after. */
  before: IsoDate | null;
  /** For an end date: the event's start date, which the end can't come before. */
  after: IsoDate | null;
  /** Whether the page text names a year as a whole word. */
  pageNames: (year: number) => boolean;
}

export type YearBasis =
  "weekday" | "before" | "after" | "stamp" | "event-year" | "page-year" | "window";

export interface ResolvedDate {
  date: IsoDate;
  /** Where the year came from; every basis but "window" is something the page states. */
  basis: YearBasis;
}

function daysBetween(from: IsoDate, to: IsoDate): number {
  return (Date.parse(to) - Date.parse(from)) / DAY_MS;
}

/** The first occurrence of this month and day on or after `from` (29 February: a leap year). */
function onOrAfter(from: IsoDate, month: number, day: number): IsoDate | null {
  const year = Number(from.slice(0, 4));
  for (let y = year; y <= year + 8; y++) {
    const date = isoDate(y, month, day);
    if (date !== null && date >= from) return date;
  }
  return null;
}

/** The last occurrence of this month and day on or before `to`. */
function onOrBefore(to: IsoDate, month: number, day: number): IsoDate | null {
  const year = Number(to.slice(0, 4));
  for (let y = year; y >= year - 8; y--) {
    const date = isoDate(y, month, day);
    if (date !== null && date <= to) return date;
  }
  return null;
}

function shiftDays(date: IsoDate, days: number): IsoDate {
  return new Date(Date.parse(date) + days * DAY_MS).toISOString().slice(0, 10);
}

/**
 * Seen on `anchor`: the coming occurrence if it is this year, or a January/February date within
 * ROLLOVER_DAYS ("15 January" from mid-December); otherwise the last one, already past.
 */
function fromAnchor(anchor: IsoDate, month: number, day: number): IsoDate | null {
  const next = onOrAfter(anchor, month, day);
  if (
    next !== null &&
    (next.slice(0, 4) === anchor.slice(0, 4) ||
      (month <= 2 && daysBetween(anchor, next) <= ROLLOVER_DAYS))
  ) {
    return next;
  }
  return onOrBefore(anchor, month, day);
}

/** A page dated (published or updated) this long after an event may still be about it (a recap). */
const STAMP_GRACE_DAYS = 60;

/**
 * The year of a date quoted without one. `modelDate` is what the model read (its year is a guess).
 * Explicit page signals come first, in order; `window` (from today) is the fallback heuristic.
 */
export function resolveYearless(modelDate: IsoDate, signals: YearSignals, now: Date): ResolvedDate {
  const month = Number(modelDate.slice(5, 7));
  const day = Number(modelDate.slice(8, 10));
  const modelYear = Number(modelDate.slice(0, 4));
  const today = now.toISOString().slice(0, 10);

  // 1. "Tuesday, 18 October": the years that day was a Tuesday; the one nearest the page's date.
  const weekday = quotedWeekday(signals.quote, day);
  if (weekday !== null) {
    const anchor = signals.stamp ?? today;
    const anchorYear = Number(anchor.slice(0, 4));
    const fits: IsoDate[] = [];
    for (let year = anchorYear - 10; year <= anchorYear + 2; year++) {
      const date = isoDate(year, month, day);
      if (date !== null && new Date(date).getUTCDay() === weekday) fits.push(date);
    }
    const nearest = fits.sort(
      (a, b) => Math.abs(daysBetween(anchor, a)) - Math.abs(daysBetween(anchor, b)),
    )[0];
    if (nearest !== undefined) return { date: nearest, basis: "weekday" };
  }

  // 2. A deadline is on or before the event's last day (its latest occurrence by then); an end
  //    comes after the start ("Dec 28 – Jan 3"). Half a year off or more, the page is about
  //    something else (last year's deadline), so the other signals decide.
  if (signals.before !== null) {
    const date = onOrBefore(signals.before, month, day);
    if (date !== null && daysBetween(date, signals.before) <= RELATED_DAYS) {
      return { date, basis: "before" };
    }
  }
  if (signals.after !== null) {
    const date = onOrAfter(signals.after, month, day);
    if (date !== null && daysBetween(signals.after, date) <= RELATED_DAYS) {
      return { date, basis: "after" };
    }
  }

  // 3. When the page was published or last updated: an announcement comes before its event, so
  //    the first occurrence from (just before) the stamp. Used only when that is already past: a
  //    2022 page's "18 October" was in 2022. A recent stamp proves nothing about the year ahead
  //    (sites re-stamp pages they never edit), so the signals below decide then.
  if (signals.stamp !== null) {
    const date = onOrAfter(shiftDays(signals.stamp, -STAMP_GRACE_DAYS), month, day);
    if (date !== null && date < today) return { date, basis: "stamp" };
  }

  // 4. The year the title or URL names ("Hack Canada 2027"); a November/December start may be in
  //    the year before (a winter school "28 December – 3 January" of the 2027 edition).
  if (signals.eventYear !== null) {
    const year = month >= 11 && modelYear === signals.eventYear - 1 ? modelYear : signals.eventYear;
    const date = isoDate(year, month, day);
    if (date !== null) return { date, basis: "event-year" };
  }

  // 5. The year the model read, when the page names exactly that year somewhere.
  const named = signals.pageNames(modelYear) ? isoDate(modelYear, month, day) : null;
  if (named !== null) return { date: named, basis: "page-year" };

  // 6. Fallback: this year, rolled into next year only within the tight window ahead.
  return { date: fromAnchor(today, month, day) ?? modelDate, basis: "window" };
}
