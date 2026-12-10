import { describe, expect, it } from "vitest";
import { BILLED, posterTitle, rebill, season, tierOf } from "./poster.ts";

describe("poster", () => {
  it("bills a title short: no emoji, no subtitle, at most 34 characters", () => {
    expect(posterTitle("🚀 DevFest Santander 2026")).toBe("DevFest Santander 2026");
    expect(posterTitle("CERN OPENLAB Summer Student Programme 2027 | Fully Funded")).toBe(
      "CERN OPENLAB Summer Student…",
    );
    expect(posterTitle("Athens Autonomous Robotics Competition")).toBe(
      "Athens Autonomous Robotics…",
    );
    expect(posterTitle("Product Design Systems Meetup (Online)")).toBe(
      "Product Design Systems Meetup",
    );
    expect(posterTitle("Apps4Athens 3.0 Gov Hackathon: 3ος Ετήσιος Μαραθώνιος")).toBe(
      "Apps4Athens 3.0 Gov Hackathon",
    );
    // A short lead before the dash is a brand, not a title: keep the rest.
    expect(posterTitle("Amazon — 2027 SDE Intern")).toBe("Amazon — 2027 SDE Intern");
    expect(posterTitle("x".repeat(40))).toHaveLength(34);
    expect(posterTitle("(Online)")).toBe("(Online)");
  });

  it("names the season the bill is for", () => {
    expect(season(new Date(2026, 11, 11))).toBe("Winter 26/27");
    expect(season(new Date(2027, 0, 5))).toBe("Winter 26/27");
    expect(season(new Date(2027, 3, 1))).toBe("Spring 27");
    expect(season(new Date(2027, 6, 1))).toBe("Summer 27");
    expect(season(new Date(2027, 9, 1))).toBe("Autumn 27");
  });

  it("bills by position and re-bills without losing or duplicating an act", () => {
    expect([0, 1, 2, 3, 8, 9].map(tierOf)).toEqual([0, 1, 1, 2, 2, 3]);
    const order = Array.from({ length: 18 }, (_, index) => index + 1);
    for (let run = 0; run < 50; run++) {
      const next = rebill(order);
      expect([...next].sort((a, b) => a - b)).toEqual(order);
      expect(next).not.toEqual(order);
    }
    expect(rebill([1, 2])).toEqual([2, 1]);
    expect(rebill([7])).toEqual([7]);
    expect(BILLED).toBe(9);
  });
});
