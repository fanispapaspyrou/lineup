import type { FeedEvent } from "../shared/api.ts";
import { stubDate } from "./ticket.ts";

/** The event's own facts, short enough to be drawn. Null when the event doesn't say, or isn't sure. */
export interface CoverFacts {
  /** "Athens", "Online". */
  place: string | null;
  /** "20 Nov". */
  starts: string | null;
  /** "31 Oct". */
  deadline: string | null;
  /** "€10k", when the event names one plain amount of money. */
  prize: string | null;
  /** How long it runs, when both times are known and it is three days or less. */
  hours: number | null;
}

const MAX_PLACE = 18;
const HOUR_MS = 3_600_000;

const NUMBERS = /\d+(?:[.,\s]\d+)*/g;
/** One amount in dollars, euros or pounds, the sign on either side. "CA$" and "R$" are neither. */
const AMOUNT =
  /(?<![\p{L}])([$€£])\s?(\d+(?:[.,\s]\d+)*)\s?(k|m|million)?(?![\p{L}\d]|[.,\s]\d)|(\d+(?:[.,\s]\d+)*)\s?(k|m|million)?\s?([$€£]|eur|euros?|usd|gbp|ευρώ)(?![\p{L}\d$€£])/iu;
/** Words that make the amount something else: a ceiling, a value, credits, past editions. */
const NOT_THE_PRIZE =
  /up to|έως|worth|valued?|credits?|vouchers?|κουπόνι|coupons?|gift|discount|licen[cs]e|since|to date|all[- ]time|\d\s?\+|over|more than|per |each|ανά/i;
/** "$5,000 CAD": the sign says dollars, the code says whose. */
const OTHER_CODE = /\d\s?(?:k|m)?\s?(?!USD|EUR|GBP)[A-Z]{3}\b/;
const SIGNS: Record<string, string> = {
  eur: "€",
  euro: "€",
  euros: "€",
  ευρώ: "€",
  usd: "$",
  gbp: "£",
};

/**
 * "$25,000 in prizes" -> "$25k". Strict on purpose: a cover has no room for a caveat, so two
 * numbers, a ceiling or anything that isn't plain money gives null.
 */
export function shortPrize(prizes: string | null): string | null {
  if (prizes === null || NOT_THE_PRIZE.test(prizes) || OTHER_CODE.test(prizes)) return null;
  if ((prizes.match(NUMBERS) ?? []).length !== 1) return null;
  const match = AMOUNT.exec(prizes);
  if (match === null) return null;
  const sign = (match[1] ?? match[6] ?? "").toLowerCase();
  // Three digits after a separator are thousands ("10.000", "10 000"); one or two are decimals.
  const digits = (match[2] ?? match[4] ?? "")
    .replace(/[.,\s](?=\d{3}(?!\d))/g, "")
    .replace(",", ".");
  const unit = (match[3] ?? match[5] ?? "").toLowerCase();
  const value = Number(digits) * (unit === "" ? 1 : unit === "k" ? 1000 : 1_000_000);
  if (!Number.isFinite(value) || value <= 0) return null;
  const short =
    value >= 1_000_000 && value % 100_000 === 0
      ? `${String(value / 1_000_000)}m`
      : value >= 1000 && value % 100 === 0
        ? `${String(value / 1000)}k`
        : String(value);
  return short.length > 5 ? null : `${SIGNS[sign] ?? sign}${short}`;
}

function dayAndMonth(event: FeedEvent, iso: string | null): string | null {
  const date = stubDate({ ...event, startsAt: iso });
  return date === null ? null : `${date.day} ${date.month}`;
}

/** Whole hours from start to end. A day without a time is stored as 00:00:00 to 23:59:59. */
function length({ startsAt, endsAt, unverifiedFields }: FeedEvent): number | null {
  if (startsAt === null || endsAt === null) return null;
  if (unverifiedFields.some((field) => ["time", "dates", "end date"].includes(field))) return null;
  const end = new Date(endsAt);
  if (end.getUTCSeconds() === 59) return null;
  const hours = (end.getTime() - Date.parse(startsAt)) / HOUR_MS;
  return Number.isInteger(hours) && hours > 0 && hours <= 72 ? hours : null;
}

export function coverFacts(event: FeedEvent): CoverFacts {
  const unsure = (field: string) => event.unverifiedFields.includes(field);
  const place = event.isOnline ? "Online" : unsure("location") ? null : event.city;
  return {
    place: place !== null && place.length <= MAX_PLACE ? place : null,
    starts: unsure("dates") ? null : dayAndMonth(event, event.startsAt),
    deadline: unsure("deadline") ? null : dayAndMonth(event, event.applyDeadline),
    prize: unsure("prizes") ? null : shortPrize(event.prizes),
    hours: length(event),
  };
}
