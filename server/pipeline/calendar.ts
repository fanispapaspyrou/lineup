import { z } from "zod";
import { localDate, zonedToUtc } from "./dates.js";
import type { ScoutedEvent, StoredEvent } from "./types.js";

// Keep the original schedule alongside the listing, separate from the model's mutable answer.
// Only the two calendar adapters generate these fields. Old rows have no calendar evidence.
const scheduleSchema = z.object({
  startsAt: z.iso.datetime(),
  endsAt: z.iso.datetime().optional(),
  timezone: z.string(),
  assumedZone: z.boolean().optional(),
});
export type CalendarSchedule = z.infer<typeof scheduleSchema>;

export function calendarSchedule(
  event: Pick<ScoutedEvent, "source" | "listingText">,
): CalendarSchedule | null {
  if ((event.source !== "luma" && event.source !== "ics") || !event.listingText) return null;
  let listing: unknown;
  try {
    listing = JSON.parse(event.listingText);
  } catch {
    return null;
  }
  return scheduleSchema.safeParse(listing).data ?? null;
}

/** A later poll can move a calendar event without paying to re-read its page. Only replace
 * complete schedules. A UTC-only copy of a Luma event must not overwrite its native zone. */
export function calendarRefresh(
  current: Pick<
    ScoutedEvent,
    "source" | "listingText" | "timezone" | "unverifiedFields" | "dedupeHash"
  >,
  incoming: ScoutedEvent,
) {
  const next = calendarSchedule(incoming);
  if (!next?.endsAt || !incoming.listingText || current.listingText === incoming.listingText)
    return null;
  const previous = calendarSchedule(current);
  if (next.assumedZone && previous && !previous.assumedZone) return null;
  const keepZone = next.assumedZone && !current.unverifiedFields.includes("timezone");
  const flags = current.unverifiedFields.filter(
    (field) => !["time", "dates", "end date", "timezone"].includes(field),
  );
  if (next.assumedZone && !keepZone) flags.push("timezone");
  return {
    listingText: incoming.listingText,
    // Release the former day's unique key. Another listing may already own the new key.
    dedupeHash: current.dedupeHash === incoming.dedupeHash ? current.dedupeHash : null,
    startsAt: next.startsAt,
    endsAt: next.endsAt,
    timezone: keepZone ? current.timezone : next.timezone,
    unverifiedFields: flags,
  };
}

/** The lines of a source's listing text that state when the event runs. */
function scheduleLines(listingText: string): string {
  return (listingText.match(/^(?:submission period|dates?):.*$/gim) ?? []).join("\n");
}

/** The exact instants a listing states ("Dates: 2027-01-09T10:00:00+00:00 to …"), as CTFtime does. */
function listedInstants(schedule: string): { startsAt: string; endsAt: string } | null {
  const [start, end] = [
    ...schedule.matchAll(/\d{4}-\d{2}-\d{2}T[\d:.]+(?:Z|[+-]\d{2}:?\d{2})/g),
  ].map((match) => Date.parse(match[0]));
  if (start === undefined || end === undefined || Number.isNaN(start) || Number.isNaN(end))
    return null;
  return { startsAt: new Date(start).toISOString(), endsAt: new Date(end).toISOString() };
}

export interface ListingChange {
  listingText: string;
  /** Set when the listed dates moved the event. */
  dates?: {
    dedupeHash: string | null;
    startsAt: string | null;
    endsAt: string | null;
    timezone: string;
    applyDeadline: null;
    unverifiedFields: string[];
  };
}

/**
 * A later scout run can move an event without paying to re-read its page: when the dates its source
 * lists have changed since they were stored, the new ones replace the old. Everything else the page
 * said is kept, except an application deadline, which belonged to the old dates. A day the event
 * already has keeps its hours: the page may have been read again since the listing changed. Null
 * when there is nothing to store.
 */
export function listingRefresh(
  current: Pick<
    StoredEvent,
    | "status"
    | "listingText"
    | "timezone"
    | "unverifiedFields"
    | "dedupeHash"
    | "startsAt"
    | "endsAt"
  >,
  incoming: ScoutedEvent,
): ListingChange | null {
  const { listingText } = incoming;
  if (listingText === undefined) return null;
  const pending = current.status === "pending_extraction";
  // A waiting event is read from its latest listing. So is a row stored before its source gave
  // listing text: remember it, to compare with next time.
  const textOnly = pending || current.listingText === undefined ? { listingText } : null;
  const next = scheduleLines(listingText);
  if (
    current.listingText === undefined ||
    next === "" ||
    next === scheduleLines(current.listingText) ||
    incoming.startsAt === null
  ) {
    return textOnly;
  }
  // A page not read yet has no zone of its own; one that was read stated the event's zone.
  const timezone = pending ? incoming.timezone : current.timezone;
  const exact = listedInstants(next);
  const move = (now: string | null, listed: string | null, clock: string): string | null => {
    if (listed === null) return now;
    const day = localDate(listed, incoming.timezone);
    return now !== null && localDate(now, timezone) === day
      ? now
      : zonedToUtc(day, clock, timezone);
  };
  const startsAt = exact?.startsAt ?? move(current.startsAt, incoming.startsAt, "00:00:00");
  const endsAt = exact?.endsAt ?? move(current.endsAt, incoming.endsAt, "23:59:59");
  if (startsAt === current.startsAt && endsAt === current.endsAt) return { listingText };
  return {
    listingText,
    dates: {
      // Release the former dates' unique key. Another listing may already own the new one.
      dedupeHash: current.dedupeHash === incoming.dedupeHash ? current.dedupeHash : null,
      startsAt,
      endsAt,
      timezone,
      applyDeadline: null,
      unverifiedFields: [
        ...new Set([...current.unverifiedFields, ...(exact === null ? ["time"] : []), "deadline"]),
      ],
    },
  };
}
