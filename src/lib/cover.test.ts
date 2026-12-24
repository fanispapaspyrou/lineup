import { describe, expect, it } from "vitest";
import { coverColors, coverType } from "../shared/cover-colors.ts";
import { coverFacts, shortPrize } from "./cover.ts";
import { TYPE_LABEL } from "./feed-query.ts";
import { sampleLineup } from "./sample-lineup.ts";

/** WCAG contrast of white on a hex colour. */
function onWhite(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((at) => {
    const value = parseInt(hex.slice(at, at + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
}

describe("covers", () => {
  it("has its own colour for every type, dark enough for white text", () => {
    const types = Object.keys(TYPE_LABEL);
    expect(new Set(types.map((type) => coverColors(type).deep)).size).toBe(types.length);
    for (const type of types) expect(onWhite(coverColors(type).deep)).toBeGreaterThanOrEqual(4.5);
  });

  it("falls back for types it has never seen", () => {
    expect(coverType("brand-new")).toBe("other");
    expect(coverType("toString")).toBe("other");
  });

  it("shortens a prize only when there is exactly one amount", () => {
    expect(shortPrize("$25,000 in prizes")).toBe("$25k");
    expect(shortPrize("€10k prizes")).toBe("€10k");
    expect(shortPrize("€1.500 for the winner")).toBe("€1.5k");
    expect(shortPrize("£750")).toBe("£750");
    expect(shortPrize("$1,000,000")).toBe("$1m");
    expect(shortPrize("€5,000 first, €2,000 second")).toBeNull();
    expect(shortPrize("Swag and mentoring")).toBeNull();
    expect(shortPrize(null)).toBeNull();
  });

  it("takes the day, place and length from the event", () => {
    const [cup, sprint] = sampleLineup(["Robotics", "AI"]);
    if (cup === undefined || sprint === undefined) throw new Error("no samples");
    expect(coverFacts(cup)).toEqual({
      place: "Athens",
      starts: "20 Nov",
      deadline: "31 Oct",
      prize: "€10k",
      hours: 32,
    });
    expect(coverFacts(sprint)).toMatchObject({ place: "Online", hours: 48 });
    expect(coverFacts({ ...cup, startsAt: null, applyDeadline: null, city: null })).toMatchObject({
      place: null,
      starts: null,
      deadline: null,
      hours: null,
    });
  });
});
