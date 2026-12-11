import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { metaStamps } from "./page.js";
import {
  pageStamp,
  quotedWeekday,
  resolveYearless,
  ROLLOVER_DAYS,
  singleYear,
  type YearSignals,
} from "./yearless.js";

const december = new Date("2026-12-11T09:00:00Z");
const signals = (overrides: Partial<YearSignals> = {}): YearSignals => ({
  quote: "",
  stamp: null,
  eventYear: null,
  before: null,
  after: null,
  pageNames: () => false,
  ...overrides,
});

describe("resolveYearless: the fallback window from today", () => {
  it("treats '12 March' seen in December as the March just gone (a stale page)", () => {
    for (const model of ["2026-03-12", "2027-03-12"]) {
      expect(resolveYearless(model, signals(), december)).toEqual({
        date: "2026-03-12",
        basis: "window",
      });
    }
  });

  it("rolls '15 January' seen in December into next year", () => {
    for (const model of ["2026-01-15", "2027-01-15"]) {
      expect(resolveYearless(model, signals(), december)).toEqual({
        date: "2027-01-15",
        basis: "window",
      });
    }
  });

  it("rolls over only within the window, and only into January and February", () => {
    // 11 Dec + 75 days = 24 Feb.
    expect(ROLLOVER_DAYS).toBe(75);
    expect(resolveYearless("2027-02-24", signals(), december).date).toBe("2027-02-24");
    expect(resolveYearless("2027-02-25", signals(), december).date).toBe("2026-02-25");
    // In October, January is too far ahead.
    expect(resolveYearless("2027-01-15", signals(), new Date("2026-10-01T00:00:00Z")).date).toBe(
      "2026-01-15",
    );
    // A date still ahead this year stays this year.
    expect(resolveYearless("2027-12-20", signals(), december).date).toBe("2026-12-20");
    // 29 February exists only in leap years: the last one, or the coming one within the window.
    expect(resolveYearless("2027-02-29", signals(), december).date).toBe("2024-02-29");
    expect(resolveYearless("2024-02-29", signals(), new Date("2027-12-20T00:00:00Z")).date).toBe(
      "2028-02-29",
    );
  });
});

describe("resolveYearless: what the page says comes first", () => {
  it("reads the year from a weekday next to the date", () => {
    expect(quotedWeekday("Tuesday, 18 October 16:15", 18)).toBe(2);
    expect(quotedWeekday("Κυριακή, 20 Δεκεμβρίου", 20)).toBe(0);
    expect(quotedWeekday("Sat Mar 13", 13)).toBe(6);
    expect(quotedWeekday("Tuesday and 18 October", 18)).toBeNull();
    // A weekday range belongs to the range of days, not to its first day.
    expect(quotedWeekday("Sat–Sun 7–8 March", 7)).toBeNull();
    expect(quotedWeekday("Sat–Sun 7–8 March", 8)).toBeNull();
    expect(quotedWeekday("Saturday and Sunday, 7-8 March", 7)).toBeNull();
    expect(quotedWeekday("Saturday 7 – Sunday 8 March", 8)).toBe(0);
    expect(quotedWeekday("Saturday 7 – Sunday 8 March", 7)).toBe(6);
    // 18 October was a Tuesday in 2022 (and 2016, 2033): the nearest to the page's own date.
    expect(
      resolveYearless("2027-10-18", signals({ quote: "Tuesday, 18 October" }), december),
    ).toEqual({ date: "2022-10-18", basis: "weekday" });
    // A weekday can also confirm a date further ahead than the window allows.
    expect(
      resolveYearless("2026-03-13", signals({ quote: "Saturday 13 March" }), december).date,
    ).toBe("2027-03-13");
  });

  it("reads a deadline against the event's start, and an end against its start", () => {
    const deadline = signals({ before: "2027-01-08" });
    expect(resolveYearless("2027-12-07", deadline, december)).toEqual({
      date: "2026-12-07",
      basis: "before",
    });
    // Half a year or more before the start is no deadline of this event: the window decides.
    expect(resolveYearless("2026-06-01", signals({ before: "2026-12-20" }), december).basis).toBe(
      "window",
    );
    expect(resolveYearless("2026-01-03", signals({ after: "2026-12-28" }), december)).toEqual({
      date: "2027-01-03",
      basis: "after",
    });
  });

  it("reads the year a stale page was published or updated in", () => {
    const stamped = signals({ stamp: "2022-10-24" });
    expect(resolveYearless("2027-10-18", stamped, december)).toEqual({
      date: "2022-10-18",
      basis: "stamp",
    });
    // A page published in late 2025 announced a date after it: January 2026, long past.
    expect(resolveYearless("2027-01-15", signals({ stamp: "2025-12-01" }), december).date).toBe(
      "2026-01-15",
    );
    expect(resolveYearless("2027-05-10", signals({ stamp: "2025-12-01" }), december).date).toBe(
      "2026-05-10",
    );
  });

  it("never reads a recent announcement's coming date backwards", () => {
    // Published 20 November 2026, "Hackathon on 14 March": March 2027, which the stamp can't
    // confirm (sites re-stamp pages), so the other signals decide; with a year named, it's used.
    const announced = signals({ stamp: "2026-11-20", pageNames: (year) => year === 2027 });
    expect(resolveYearless("2027-03-14", announced, december)).toEqual({
      date: "2027-03-14",
      basis: "page-year",
    });
    // The title's year beats a stamp from before the event.
    expect(
      resolveYearless("2026-01-08", signals({ stamp: "2026-06-01", eventYear: 2027 }), december),
    ).toEqual({ date: "2027-01-08", basis: "event-year" });
  });

  it("then a year the title or URL names, then the model's year if the page names it", () => {
    expect(resolveYearless("2026-01-08", signals({ eventYear: 2027 }), december)).toEqual({
      date: "2027-01-08",
      basis: "event-year",
    });
    // A late-December start of the edition named for the next year.
    expect(resolveYearless("2026-12-28", signals({ eventYear: 2027 }), december).date).toBe(
      "2026-12-28",
    );
    const names2027 = signals({ pageNames: (year) => year === 2027 });
    expect(resolveYearless("2027-03-03", names2027, december)).toEqual({
      date: "2027-03-03",
      basis: "page-year",
    });
    // A neighbouring year is no longer enough: the window decides.
    expect(
      resolveYearless("2027-03-03", signals({ pageNames: (y) => y === 2026 }), december),
    ).toEqual({ date: "2026-03-03", basis: "window" });
  });
});

describe("page stamps", () => {
  it("finds labelled publish and update dates, latest first, never after today", () => {
    expect(pageStamp("Τελευταία ενημέρωση: 24-10-2022", december)).toBe("2022-10-24");
    expect(pageStamp("Last updated: 12 January 2024", december)).toBe("2024-01-12");
    expect(pageStamp("Published on March 5, 2025", december)).toBe("2025-03-05");
    expect(
      pageStamp(
        'Structured data: {"datePublished":"2021-05-01","dateModified":"2023-02-03"}',
        december,
      ),
    ).toBe("2023-02-03");
    expect(pageStamp("Updated 2030-01-01", december)).toBeNull();
    // An embedded video's upload date (last edition's recap) doesn't date the page.
    expect(pageStamp('{"@type":"VideoObject","uploadDate":"2025-04-02"}', december)).toBeNull();
    expect(pageStamp("Runs 18 October 2022", december)).toBeNull();
    expect(pageStamp("", december, ["2024-06-01"])).toBe("2024-06-01");
  });

  it("reads publish and modified meta tags, nothing else", () => {
    const html = `<head>
      <meta property="article:published_time" content="2022-10-20T09:00:00+03:00">
      <meta property="og:updated_time" content="2022-10-24T09:00:00+03:00">
      <meta itemprop="dateModified" content="2023-01-02">
      <meta name="description" content="2026-01-01 is not a stamp">
      <meta property="article:modified_time" content="not a date">
    </head>`;
    expect(metaStamps(html)).toEqual(["2022-10-20", "2022-10-24", "2023-01-02"]);
  });

  it("finds the one year a title or URL names", () => {
    expect(singleYear("Hack Canada 2027 https://hackcanada.org/")).toBe(2027);
    expect(singleYear("Talk https://example.org/events/2022/")).toBe(2022);
    // A blog permalink's date is when the post was written.
    expect(singleYear("AI workshop https://uni.example.gr/2026/11/ai-workshop/")).toBeNull();
    expect(singleYear("AI workshop 2027 https://uni.example.gr/2026/11/05/ai-workshop/")).toBe(
      2027,
    );
    expect(singleYear("2026 recap, 2027 edition")).toBeNull();
    expect(singleYear("Room 12027")).toBeNull();
  });
});

describe("answer-key page: AUEB talk of 2022", () => {
  it("dates 'Tuesday, 18 October' to 2022 from the page itself", () => {
    const recorded = JSON.parse(
      readFileSync("fixtures/answer-key/pages/aueb-ai-talk.json", "utf8"),
    ) as { page: { text: string } };
    const stamp = pageStamp(recorded.page.text, december);
    expect(stamp).toBe("2022-10-24");
    const quote = "Tuesday, 18 October 16:15";
    expect(resolveYearless("2026-10-18", signals({ quote, stamp }), december).date).toBe(
      "2022-10-18",
    );
  });
});
