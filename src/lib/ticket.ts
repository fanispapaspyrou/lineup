import { TYPE_LABEL } from "./feed-query.ts";
import { formatDay, formatPlace } from "./format.ts";
import type { FeedEvent } from "../shared/api.ts";

export const ACCESS_LABEL = {
  open: "Open",
  application: "Application required",
  invite: "Invite only",
} as const;

const DAY_MS = 86_400_000;
const CLOSING_BADGE_DAYS = 14;

function localIsoDay(date: Date, timezone: string): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

/** A crisp urgency label when an application deadline is within 14 calendar days. */
export function closingBadgeLabel(applyDeadline: string | null, timezone: string): string | null {
  if (applyDeadline === null) return null;
  const deadlineMs = Date.parse(applyDeadline);
  const now = new Date();
  if (deadlineMs < now.getTime()) return null;
  const todayDay = localIsoDay(now, timezone);
  const deadlineDay = localIsoDay(new Date(deadlineMs), timezone);
  const diffDays = Math.round(
    (Date.parse(`${deadlineDay}T00:00:00Z`) - Date.parse(`${todayDay}T00:00:00Z`)) / DAY_MS,
  );
  if (diffDays < 0 || diffDays > CLOSING_BADGE_DAYS) return null;
  if (diffDays === 0) return "Closes today";
  if (diffDays === 1) return "Closes tomorrow";
  return `Closes in ${String(diffDays)} days`;
}

/** Billing follows the score: an 8+ is a headliner, a Quick match is pencilled in. */
export function billing(event: FeedEvent): "headliner" | "support" | "pencilled" {
  if (event.scoreSource === "quick") return "pencilled";
  return event.score >= 8 ? "headliner" : "support";
}

/** "Hackathon, online" / "Meetup in Athens, Greece": the type, then where. */
export function typeAndPlace(event: FeedEvent): { type: string; where: string } {
  const type = TYPE_LABEL[event.type] ?? event.type;
  // Link and RSS events can arrive with no venue at all: then the type stands alone.
  const place = formatPlace(event).trim();
  return { type, where: event.isOnline ? ", online" : place === "" ? "" : ` in ${place}` };
}

/** The date that decides what you do next: the deadline while there is one, else the start. */
export function keyDate(event: FeedEvent): {
  label: "Apply by" | "Starts";
  day: string;
  month: string;
  full: string;
} | null {
  const deadline = event.applyDeadline;
  const iso = deadline ?? event.startsAt;
  if (iso === null) return null;
  const sheet = stubDate({ ...event, startsAt: iso });
  if (sheet === null) return null;
  return {
    label: deadline === null ? "Starts" : "Apply by",
    ...sheet,
    full: formatDay(iso, event.timezone),
  };
}

/** The stub's printed date: "20" over "Feb", in the event's own timezone. */
export function stubDate(event: FeedEvent): { day: string; month: string } | null {
  if (event.startsAt === null) return null;
  const date = new Date(event.startsAt);
  if (Number.isNaN(date.getTime())) return null;
  const part = (options: Intl.DateTimeFormatOptions) => {
    try {
      return new Intl.DateTimeFormat("en-GB", { ...options, timeZone: event.timezone }).format(
        date,
      );
    } catch {
      return new Intl.DateTimeFormat("en-GB", options).format(date);
    }
  };
  return { day: part({ day: "numeric" }), month: part({ month: "short" }) };
}

/**
 * "20–21 Feb", "30 Jan – 2 Feb" or "15 Jan": a ticket's compact date, in the event's zone. A
 * range that crosses a year names both years: "5 Jan 2027 – 3 Jan 2028".
 */
export function shortDates(event: FeedEvent): string | null {
  if (event.startsAt === null) return null;
  const parts = (iso: string) => {
    const date = new Date(iso);
    const format = (options: Intl.DateTimeFormatOptions) => {
      try {
        return new Intl.DateTimeFormat("en-GB", { ...options, timeZone: event.timezone }).format(
          date,
        );
      } catch {
        return new Intl.DateTimeFormat("en-GB", options).format(date);
      }
    };
    return {
      day: format({ day: "numeric" }),
      month: format({ month: "short" }),
      year: format({ year: "numeric" }),
    };
  };
  const start = parts(event.startsAt);
  if (event.endsAt === null) return `${start.day} ${start.month}`;
  const end = parts(event.endsAt);
  if (start.year !== end.year) {
    return `${start.day} ${start.month} ${start.year} – ${end.day} ${end.month} ${end.year}`;
  }
  if (start.month === end.month) {
    return start.day === end.day
      ? `${start.day} ${start.month}`
      : `${start.day}–${end.day} ${start.month}`;
  }
  return `${start.day} ${start.month} – ${end.day} ${end.month}`;
}

/** How a score reads aloud. */
export const scoreLabel = (event: FeedEvent) =>
  billing(event) === "pencilled" ? "AI score pending" : `Score ${String(event.score)} out of 10`;
