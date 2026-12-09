import { describe, expect, it } from "vitest";
import type { ActivityDay } from "../store/store.js";
import { activeUserStats, formatStats, lookbackStart, utcDay } from "./active-users.js";

const now = new Date("2026-12-09T15:00:00.000Z");
const row = (userId: string, day: string): ActivityDay => ({ userId, day });

describe("active user stats", () => {
  it("counts distinct users today, in the last 7 days and in the last 30 days", () => {
    const rows = [
      row("a", "2026-12-09"),
      row("b", "2026-12-09"),
      row("a", "2026-12-08"), // a again: still one user
      row("c", "2026-12-03"), // 7th day back: inside WAU
      row("d", "2026-12-02"), // 8th day back: outside WAU, inside MAU
      row("e", "2026-11-10"), // 30th day back: inside MAU
      row("f", "2026-11-09"), // 31st day back: outside MAU
    ];
    const stats = activeUserStats(rows, now, 2);
    expect(stats).toMatchObject({ today: "2026-12-09", dau: 2, wau: 3, mau: 5 });
    expect(stats.weekly).toEqual([
      { from: "2026-11-26", to: "2026-12-02", active: 1 },
      { from: "2026-12-03", to: "2026-12-09", active: 3 },
    ]);
  });

  it("reads back far enough for the 30-day window or every weekly window", () => {
    expect(lookbackStart(now, 2)).toBe("2026-11-10");
    expect(lookbackStart(now, 8)).toBe("2026-10-15");
    expect(utcDay(new Date("2026-12-09T23:59:59.999Z"))).toBe("2026-12-09");
  });

  it("formats a report with week-over-week change", () => {
    const report = formatStats({
      today: "2026-12-09",
      dau: 1,
      wau: 6,
      mau: 9,
      weekly: [
        { from: "2026-11-19", to: "2026-11-25", active: 0 },
        { from: "2026-11-26", to: "2026-12-02", active: 4 },
        { from: "2026-12-03", to: "2026-12-09", active: 6 },
      ],
    });
    expect(report).toContain("Last 7 days (WAU):    6");
    expect(report).toContain("Last 30 days (MAU):   9");
    expect(report).toContain("2026-11-26 → 2026-12-02       4  (new)");
    expect(report).toContain("2026-12-03 → 2026-12-09       6  (+50%)");
  });
});
