import { describe, expect, it } from "vitest";
import type { FeedEvent } from "../shared/api.ts";
import { safeHttpUrl } from "./format.ts";
import {
  buildDeadlineIcs,
  buildIcs,
  googleCalendarUrl,
  googleDeadlineCalendarUrl,
  icsFileName,
} from "./ics.ts";

const base: FeedEvent = {
  id: 42,
  title: "Athens Autonomous Robotics Competition",
  type: "competition",
  organiser: "Athena Robotics Lab",
  url: "https://example.test/events/athens-robotics-competition",
  registerUrl: null,
  startsAt: "2027-02-20T07:00:00.000Z",
  endsAt: "2027-02-21T16:00:00.000Z",
  timezone: "Europe/Athens",
  locationText: "Athens, Greece",
  city: "Athens",
  country: "Greece",
  isOnline: false,
  accessType: "application",
  applyDeadline: null,
  resultsDate: null,
  cost: null,
  travelSupport: null,
  prizes: null,
  eligibility: null,
  selectivity: null,
  summary: "Build robots; win things.",
  tags: [],
  unverifiedFields: [],
  tier: "local",
  score: 8,
  reason: null,
  scoreParts: null,
  scoreSource: "llm",
  status: null,
  addedByMe: false,
  goingCount: 0,
};

const now = new Date("2026-12-05T10:00:00.000Z");

describe("buildIcs", () => {
  it("writes one UTC event with escaped text and CRLF lines", () => {
    const ics = buildIcs(base, now);
    expect(ics).not.toBeNull();
    const lines = (ics ?? "").split("\r\n");
    expect(lines).toContain("DTSTART:20270220T070000Z");
    expect(lines).toContain("DTEND:20270221T160000Z");
    expect(lines).toContain("DTSTAMP:20261205T100000Z");
    expect(lines).toContain("SUMMARY:Athens Autonomous Robotics Competition");
    expect(lines).toContain("LOCATION:Athens\\, Greece");
    expect(lines).toContain("UID:event-42@meetlineup.app");
    expect(ics).toContain("DESCRIPTION:Build robots\\; win things.\\n\\nhttps://example.test/");
    expect(ics?.endsWith("END:VCALENDAR\r\n")).toBe(true);
  });

  it("gives an event without an end (or a bad one) two hours", () => {
    for (const endsAt of [null, "2027-02-20T06:00:00.000Z"]) {
      expect(buildIcs({ ...base, endsAt }, now)).toContain("DTEND:20270220T090000Z");
    }
  });

  it("exports date-only listings as all-day events with an exclusive end", () => {
    // normalize.ts stores 20–21 Mar (Athens) as 00:00 to 23:59:59 local with "time" unverified.
    const dateOnly = {
      ...base,
      startsAt: "2027-03-19T22:00:00.000Z",
      endsAt: "2027-03-21T21:59:59.000Z",
      unverifiedFields: ["time"],
    };
    const lines = (buildIcs(dateOnly, now) ?? "").split("\r\n");
    expect(lines).toContain("DTSTART;VALUE=DATE:20270320");
    expect(lines).toContain("DTEND;VALUE=DATE:20270322");
    const oneDay = buildIcs({ ...dateOnly, endsAt: null }, now) ?? "";
    expect(oneDay).toContain("DTEND;VALUE=DATE:20270321");
    // A known start time with an unverified end stays a timed event.
    const timed = buildIcs({ ...dateOnly, startsAt: "2027-03-20T07:00:00.000Z" }, now) ?? "";
    expect(timed).toContain("DTSTART:20270320T070000Z");
  });

  it("escapes every kind of line break", () => {
    const ics = buildIcs({ ...base, title: "One\rTwo\r\nThree\nFour" }, now) ?? "";
    expect(ics).toContain("SUMMARY:One\\nTwo\\nThree\\nFour");
    expect(ics.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
  });

  it("returns null without a start date", () => {
    expect(buildIcs({ ...base, startsAt: null }, now)).toBeNull();
  });

  it("folds long lines at 75 octets without splitting characters", () => {
    const ics = buildIcs({ ...base, summary: "Ρομποτική ".repeat(30) }, now) ?? "";
    const encoder = new TextEncoder();
    for (const line of ics.split("\r\n"))
      expect(encoder.encode(line).length).toBeLessThanOrEqual(75);
    const unfolded = ics.replace(/\r\n /g, "");
    expect(unfolded).toContain("Ρομποτική Ρομποτική");
  });

  it("omits unsafe URL schemes and CRLF-injected URLs from the URL property", () => {
    const js = buildIcs({ ...base, url: "javascript:alert(1)" }, now) ?? "";
    expect(js).not.toContain("\r\nURL:");
    const crlf =
      buildIcs({ ...base, url: "https://example.test/ok\r\nBEGIN:VALARM" }, now) ?? "";
    expect(crlf).not.toContain("\r\nBEGIN:VALARM");
    expect(crlf).not.toContain("\r\nURL:");
    expect(safeHttpUrl("https://example.test/a")).toBe("https://example.test/a");
    expect(safeHttpUrl("javascript:alert(1)")).toBeNull();
    expect(safeHttpUrl("data:text/html,<script>alert(1)</script>")).toBeNull();
  });
});

describe("icsFileName", () => {
  it("slugs the title", () => {
    expect(icsFileName(base)).toBe("athens-autonomous-robotics-competition.ics");
    expect(icsFileName({ ...base, title: "!!!" })).toBe("event.ics");
  });
});

describe("googleCalendarUrl", () => {
  it("builds a pre-filled Google Calendar template URL for timed events", () => {
    const raw = googleCalendarUrl(base);
    expect(raw).not.toBeNull();
    const url = new URL(raw ?? "");
    expect(url.origin + url.pathname).toBe("https://calendar.google.com/calendar/render");
    expect(url.searchParams.get("action")).toBe("TEMPLATE");
    expect(url.searchParams.get("text")).toBe("Athens Autonomous Robotics Competition");
    expect(url.searchParams.get("dates")).toBe("20270220T070000Z/20270221T160000Z");
    expect(url.searchParams.get("location")).toBe("Athens, Greece");
    expect(url.searchParams.get("details")).toContain("Build robots; win things.");
    expect(url.searchParams.get("details")).toContain(base.url);
  });

  it("uses exclusive YYYYMMDD/YYYYMMDD dates for all-day listings and returns null without a start", () => {
    const dateOnly: FeedEvent = {
      ...base,
      startsAt: "2027-03-19T22:00:00.000Z",
      endsAt: "2027-03-21T21:59:59.000Z",
      unverifiedFields: ["time"],
    };
    const url = new URL(googleCalendarUrl(dateOnly) ?? "");
    expect(url.searchParams.get("dates")).toBe("20270320/20270322");
    expect(googleCalendarUrl({ ...base, startsAt: null })).toBeNull();
  });
});

describe("deadline calendar export", () => {
  it("builds an all-day deadline .ics and Google Calendar URL even when startsAt is null", () => {
    const withDeadline: FeedEvent = {
      ...base,
      startsAt: null,
      endsAt: null,
      applyDeadline: "2027-01-31T21:59:59.000Z",
    };
    const ics = buildDeadlineIcs(withDeadline, now) ?? "";
    expect(ics).toContain("UID:deadline-42@meetlineup.app");
    expect(ics).toContain("SUMMARY:Deadline: Athens Autonomous Robotics Competition");
    expect(ics).toContain("DTSTART;VALUE=DATE:20270131");
    expect(ics).toContain("DTEND;VALUE=DATE:20270201");

    const url = new URL(googleDeadlineCalendarUrl(withDeadline) ?? "");
    expect(url.searchParams.get("text")).toBe("Deadline: Athens Autonomous Robotics Competition");
    expect(url.searchParams.get("dates")).toBe("20270131/20270201");
    expect(buildDeadlineIcs({ ...base, applyDeadline: null }, now)).toBeNull();
    expect(googleDeadlineCalendarUrl({ ...base, applyDeadline: null })).toBeNull();
  });
});
