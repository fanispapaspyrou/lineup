import { describe, expect, it } from "vitest";
import type { ScorecardData, ScorecardEvent } from "../store/store.js";
import {
  formatScorecard,
  sourceLabel,
  sourceScorecard,
  sourceWarnings,
  type SourceScore,
} from "./source-scorecard.js";

function event(id: number, overrides: Partial<ScorecardEvent> = {}): ScorecardEvent {
  return {
    id,
    source: "devpost",
    canonicalUrl: `https://devpost.example/${String(id)}`,
    status: "ready",
    unverifiedFields: [],
    ...overrides,
  };
}

const NO_DATA: ScorecardData = { events: [], statuses: [], extractionCalls: [], health: [] };

describe("sourceLabel", () => {
  it("splits feeds and pages by host, keeps API sources whole", () => {
    expect(sourceLabel({ source: "rss", canonicalUrl: "https://www.opportunitydesk.org/x" })).toBe(
      "rss: opportunitydesk.org",
    );
    expect(sourceLabel({ source: "page", canonicalUrl: "https://aueb.gr/el/news/1" })).toBe(
      "page: aueb.gr",
    );
    expect(sourceLabel({ source: "devpost", canonicalUrl: "https://x.devpost.com/" })).toBe(
      "devpost",
    );
  });
});

describe("sourceScorecard", () => {
  it("counts outcomes, confirmed dates, users' reactions and extraction cost per source", () => {
    const desk = (id: number, overrides: Partial<ScorecardEvent> = {}) =>
      event(id, {
        source: "rss",
        canonicalUrl: `https://opportunitydesk.org/${String(id)}`,
        ...overrides,
      });
    const scores = sourceScorecard({
      ...NO_DATA,
      events: [
        event(1),
        event(2, { unverifiedFields: ["dates", "time"] }),
        event(3, { status: "closed" }),
        desk(4, { status: "rejected" }),
        desk(5, { status: "rejected" }),
        desk(6),
        desk(7, { status: "pending_extraction" }),
      ],
      statuses: [
        { eventId: 1, status: "saved" },
        { eventId: 1, status: "going" },
        { eventId: 2, status: "dismissed" },
        { eventId: 6, status: "hidden" },
        // Events outside the window are ignored.
        { eventId: 99, status: "saved" },
      ],
      extractionCalls: [
        { url: "https://devpost.example/1", costUsd: 0.002 },
        { url: "https://devpost.example/1#listing", costUsd: 0.001 },
        { url: "https://opportunitydesk.org/4", costUsd: 0.005 },
        { url: "https://elsewhere.example/", costUsd: 1 },
      ],
    });
    expect(scores).toEqual([
      {
        source: "rss: opportunitydesk.org",
        found: 4,
        ready: 1,
        closed: 0,
        rejected: 2,
        failed: 0,
        pending: 1,
        datesVerified: 1,
        saved: 0,
        dismissed: 1,
        costUsd: 0.005,
      },
      {
        source: "devpost",
        found: 3,
        ready: 2,
        closed: 1,
        rejected: 0,
        failed: 0,
        pending: 0,
        datesVerified: 1,
        saved: 2,
        dismissed: 1,
        costUsd: expect.closeTo(0.003) as number,
      },
    ]);
  });
});

describe("sourceWarnings and formatScorecard", () => {
  const base: SourceScore = {
    source: "rss: broad.example",
    found: 10,
    ready: 0,
    closed: 0,
    rejected: 0,
    failed: 0,
    pending: 0,
    datesVerified: 0,
    saved: 0,
    dismissed: 0,
    costUsd: 0,
  };

  it("flags sources that cost money for little, and stays quiet on small samples", () => {
    expect(sourceWarnings({ ...base, ready: 2, rejected: 8, datesVerified: 2 })).toEqual([
      "mostly not tech: filter it or cut it",
    ]);
    expect(sourceWarnings({ ...base, ready: 8, datesVerified: 2, costUsd: 0.05 })).toEqual([
      "dates rarely confirmed by the page",
      "costs money, nothing saved yet",
    ]);
    expect(sourceWarnings({ ...base, ready: 8, datesVerified: 8, saved: 3 })).toEqual([]);
    // Before anyone saves anything, "nothing saved" says nothing about the source.
    expect(sourceWarnings({ ...base, ready: 8, datesVerified: 8, costUsd: 0.05 }, false)).toEqual(
      [],
    );
    expect(sourceWarnings({ ...base, found: 3, rejected: 3 })).toEqual([]);
  });

  it("prints a row per source with its warnings, and the failing sources", () => {
    const text = formatScorecard(
      [{ ...base, ready: 2, rejected: 8, datesVerified: 1, costUsd: 0.0123 }],
      [
        {
          name: "rss: Opportunities for Youth",
          consecutiveFailures: 4,
          failingSince: "2026-12-01T05:17:00.000Z",
          lastError: "GET <feed url> failed: HTTP 403",
        },
        { name: "devpost", consecutiveFailures: 0, failingSince: null, lastError: null },
      ],
      28,
    );
    expect(text).toContain("last 28 days");
    expect(text).toMatch(/rss: broad\.example\s+10\s+2\s+8\s+0\s+0\s+50%\s+0\s+0\s+\$0\.012/);
    expect(text).toContain("! mostly not tech: filter it or cut it");
    expect(text).toContain("rss: Opportunities for Youth: 4 since 2026-12-01T05:17:00.000Z");
    expect(text).not.toContain("devpost:");
    expect(formatScorecard([], [], 7)).toContain("(no scout events in this window)");
  });
});
