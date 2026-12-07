import type { FeedEvent } from "../shared/api.ts";
import { safeHttpUrl } from "./format.ts";

/**
 * Client-side "Add to calendar" (SPEC "Personalized feed"): one VEVENT per file, times in UTC so
 * every calendar app shows them in the reader's zone. RFC 5545 escaping and 75-octet folding.
 */

const DEFAULT_LENGTH_MS = 2 * 60 * 60_000;

function utcStamp(date: Date): string {
  return date
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
}

function escapeText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r\n|\r|\n/g, "\\n");
}

/** Folds a content line at 75 octets (UTF-8), never inside a multi-byte character. */
function fold(line: string): string {
  const encoder = new TextEncoder();
  const parts: string[] = [];
  let current = "";
  let octets = 0;
  for (const char of line) {
    const size = encoder.encode(char).length;
    // Continuation lines start with a space, which counts toward their 75.
    const limit = parts.length === 0 ? 75 : 74;
    if (octets + size > limit) {
      parts.push(current);
      current = "";
      octets = 0;
    }
    current += char;
    octets += size;
  }
  parts.push(current);
  return parts.join("\r\n ");
}

/** Local date and time of an instant in a zone: ["2027-03-20", "00:00:00"]. */
function localParts(date: Date, timezone: string): [string, string] {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "00";
  return [
    `${get("year")}-${get("month")}-${get("day")}`,
    `${get("hour")}:${get("minute")}:${get("second")}`,
  ];
}

function nextDay(isoDate: string): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, (day ?? 1) + 1))
    .toISOString()
    .slice(0, 10);
}

/**
 * Date-only listings are stored as 00:00 to 23:59:59 in the event's zone with "time" unverified
 * (normalize.ts): those become all-day events with an exclusive end date (RFC 5545 VALUE=DATE).
 */
function allDayRange(event: FeedEvent, start: Date, end: Date | null): [string, string] | null {
  if (!event.unverifiedFields.includes("time")) return null;
  const [startDay, startTime] = localParts(start, event.timezone);
  if (startTime !== "00:00:00") return null;
  if (end === null) return [startDay, nextDay(startDay)];
  const [endDay, endTime] = localParts(end, event.timezone);
  if (endTime !== "23:59:59" || endDay < startDay) return null;
  return [startDay, nextDay(endDay)];
}

function where(event: FeedEvent): string {
  if (event.isOnline) return "Online";
  const cityCountry = [event.city, event.country].filter((part) => part !== null).join(", ");
  return event.locationText !== "" ? event.locationText : cityCountry;
}

function eventDescription(event: FeedEvent): { link: string; description: string } {
  const link = event.registerUrl ?? event.url;
  const description = [event.summary, event.reason, link]
    .filter((part): part is string => part !== null && part !== "")
    .join("\n\n");
  return { link, description };
}

function eventDates(event: FeedEvent): {
  start: Date;
  end: Date;
  allDay: [string, string] | null;
} | null {
  if (event.startsAt === null) return null;
  const start = new Date(event.startsAt);
  const parsedEnd = event.endsAt === null ? null : new Date(event.endsAt);
  const end =
    parsedEnd !== null && parsedEnd.getTime() > start.getTime()
      ? parsedEnd
      : new Date(start.getTime() + DEFAULT_LENGTH_MS);
  return { start, end, allDay: allDayRange(event, start, parsedEnd) };
}

/** Null when the event has no start date yet (the button is disabled then). */
export function buildIcs(event: FeedEvent, now: Date = new Date()): string | null {
  const range = eventDates(event);
  if (range === null) return null;
  const compact = (day: string) => day.replace(/-/g, "");
  const when =
    range.allDay === null
      ? [`DTSTART:${utcStamp(range.start)}`, `DTEND:${utcStamp(range.end)}`]
      : [
          `DTSTART;VALUE=DATE:${compact(range.allDay[0])}`,
          `DTEND;VALUE=DATE:${compact(range.allDay[1])}`,
        ];
  const { link, description } = eventDescription(event);
  const safeUrl = safeHttpUrl(link);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Lineup//meetlineup.app//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:event-${String(event.id)}@meetlineup.app`,
    `DTSTAMP:${utcStamp(now)}`,
    ...when,
    `SUMMARY:${escapeText(event.title)}`,
    `LOCATION:${escapeText(where(event))}`,
    `DESCRIPTION:${escapeText(description)}`,
    ...(safeUrl === null ? [] : [`URL:${safeUrl}`]),
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return `${lines.map(fold).join("\r\n")}\r\n`;
}

/** Pre-filled 1-tap Google Calendar template URL (no OAuth required), or null without a start date. */
export function googleCalendarUrl(event: FeedEvent): string | null {
  const range = eventDates(event);
  if (range === null) return null;
  const compact = (day: string) => day.replace(/-/g, "");
  const dates =
    range.allDay === null
      ? `${utcStamp(range.start)}/${utcStamp(range.end)}`
      : `${compact(range.allDay[0])}/${compact(range.allDay[1])}`;
  const { description } = eventDescription(event);
  const location = where(event);
  const url = new URL("https://calendar.google.com/calendar/render");
  url.searchParams.set("action", "TEMPLATE");
  url.searchParams.set("text", event.title);
  url.searchParams.set("dates", dates);
  if (location !== "") url.searchParams.set("location", location);
  if (description !== "") url.searchParams.set("details", description.slice(0, 1500));
  return url.toString();
}

export function icsFileName(event: FeedEvent): string {
  const slug = event.title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `${slug === "" ? "event" : slug}.ics`;
}

/** Saves the .ics through a temporary link: no server round trip. */
export function downloadIcs(event: FeedEvent): boolean {
  const text = buildIcs(event);
  if (text === null) return false;
  saveBlob(text, icsFileName(event));
  return true;
}

function saveBlob(text: string, filename: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: "text/calendar;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  // Some browsers read the blob after click returns.
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}

/** All-day .ics reminder for an opportunity's application deadline, or null without one. */
export function buildDeadlineIcs(event: FeedEvent, now: Date = new Date()): string | null {
  if (event.applyDeadline === null) return null;
  const [day] = localParts(new Date(event.applyDeadline), event.timezone);
  const compact = (d: string) => d.replace(/-/g, "");
  const { link, description } = eventDescription(event);
  const safeUrl = safeHttpUrl(link);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Lineup//meetlineup.app//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:deadline-${String(event.id)}@meetlineup.app`,
    `DTSTAMP:${utcStamp(now)}`,
    `DTSTART;VALUE=DATE:${compact(day)}`,
    `DTEND;VALUE=DATE:${compact(nextDay(day))}`,
    `SUMMARY:${escapeText(`Deadline: ${event.title}`)}`,
    `DESCRIPTION:${escapeText(description)}`,
    ...(safeUrl === null ? [] : [`URL:${safeUrl}`]),
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return `${lines.map(fold).join("\r\n")}\r\n`;
}

/** Pre-filled Google Calendar all-day reminder for an application deadline, or null without one. */
export function googleDeadlineCalendarUrl(event: FeedEvent): string | null {
  if (event.applyDeadline === null) return null;
  const [day] = localParts(new Date(event.applyDeadline), event.timezone);
  const compact = (d: string) => d.replace(/-/g, "");
  const { description } = eventDescription(event);
  const url = new URL("https://calendar.google.com/calendar/render");
  url.searchParams.set("action", "TEMPLATE");
  url.searchParams.set("text", `Deadline: ${event.title}`);
  url.searchParams.set("dates", `${compact(day)}/${compact(nextDay(day))}`);
  if (description !== "") url.searchParams.set("details", description.slice(0, 1500));
  return url.toString();
}

export function downloadDeadlineIcs(event: FeedEvent): boolean {
  const text = buildDeadlineIcs(event);
  if (text === null) return false;
  saveBlob(text, `deadline-${icsFileName(event)}`);
  return true;
}
