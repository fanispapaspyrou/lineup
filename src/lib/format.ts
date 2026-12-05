/** Dates are stored in UTC and shown in the event's own zone (AGENTS.md). */
export function formatEventDates(
  startsAt: string | null,
  endsAt: string | null,
  timezone: string,
): string {
  if (startsAt === null) return "Date to be announced";
  const day = (iso: string) =>
    new Intl.DateTimeFormat("en-GB", {
      timeZone: timezone,
      weekday: "short",
      day: "numeric",
      month: "short",
    }).format(new Date(iso));
  const start = day(startsAt);
  const end = endsAt === null ? start : day(endsAt);
  return start === end ? start : `${start} – ${end}`;
}

export function formatDay(iso: string, timezone: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(iso));
}
