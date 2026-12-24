import type { FeedEvent } from "../shared/api.ts";
import { stubDate } from "./ticket.ts";

/** The event's own facts, short enough to be drawn. Null leaves that part of the drawing blank. */
export interface CoverFacts {
  /** "Athens", "Online". */
  place: string | null;
  /** "20 Nov". */
  starts: string | null;
  /** "31 Oct". */
  deadline: string | null;
  /** "€10k", when the event names exactly one amount. */
  prize: string | null;
  /** How long it runs, up to three days. */
  hours: number | null;
}

const MAX_PLACE = 13;
const HOUR_MS = 3_600_000;

/** "$25,000 in prizes" -> "$25k". Two or more amounts say nothing short, so they give null. */
export function shortPrize(prizes: string | null): string | null {
  const amounts = [...(prizes ?? "").matchAll(/([€$£])\s?(\d[\d.,]*)\s?(k|m)?(?![\w])/gi)];
  const [only] = amounts;
  if (only === undefined || amounts.length > 1) return null;
  const [, currency = "", digits = "", unit = ""] = only;
  if (unit !== "") return `${currency}${digits}${unit.toLowerCase()}`;
  const value = Number(digits.replace(/[.,](?=\d{3}(?:\D|$))/g, "").replace(/[.,]$/, ""));
  if (!Number.isFinite(value) || value <= 0) return null;
  if (value >= 1_000_000 && value % 100_000 === 0) return `${currency}${String(value / 1e6)}m`;
  if (value >= 1000 && value % 100 === 0) return `${currency}${String(value / 1000)}k`;
  return `${currency}${String(value)}`;
}

function dayAndMonth(event: FeedEvent, iso: string | null): string | null {
  const date = stubDate({ ...event, startsAt: iso });
  return date === null ? null : `${date.day} ${date.month}`;
}

export function coverFacts(event: FeedEvent): CoverFacts {
  const place = event.isOnline ? "Online" : event.city;
  const span =
    event.startsAt === null || event.endsAt === null
      ? null
      : Math.round((Date.parse(event.endsAt) - Date.parse(event.startsAt)) / HOUR_MS);
  return {
    place: place !== null && place.length <= MAX_PLACE ? place : null,
    starts: dayAndMonth(event, event.startsAt),
    deadline: dayAndMonth(event, event.applyDeadline),
    prize: shortPrize(event.prizes),
    hours: span !== null && span > 0 && span <= 72 ? span : null,
  };
}
