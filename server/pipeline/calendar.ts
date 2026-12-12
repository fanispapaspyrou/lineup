import { z } from "zod";
import type { ScoutedEvent } from "./types.js";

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
