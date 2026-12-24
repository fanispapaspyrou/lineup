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

  it.each([
    ["$25,000 in prizes", "$25k"],
    ["€10k prizes", "€10k"],
    ["€10.000", "€10k"],
    ["€10 000", "€10k"],
    ["20.000 €", "€20k"],
    ["10,000 EUR", "€10k"],
    ["$10,000USD", "$10k"],
    ["€1.500 for the winner", "€1.5k"],
    ["$1.5 million", "$1.5m"],
    ["$2 million", "$2m"],
    ["500€ + goodies", "€500"],
    ["£750", "£750"],
    ["€10,000 and lab internships", "€10k"],
  ])("shortens %s to %s", (prizes, short) => {
    expect(shortPrize(prizes)).toBe(short);
  });

  it.each([
    [null],
    ["Swag and mentoring"],
    ["€5,000 first, €2,000 second"],
    ["1st $5,000; 2nd 3,000; 3rd 1,000"],
    ["10.000€, plus $500 credits"],
    ["€5-10k"],
    ["€10k-20k"],
    ["up to €5,000"],
    ["$5000 in AWS credits"],
    ["$249 CRTP voucher"],
    ["$26,000+ in prizes since 2015"],
    ["CA$5,000"],
    ["R$ 5.000"],
    ["$5,000 CAD"],
    ["₹ 1,000"],
    ["$1,234,567"],
  ])("draws no prize for %s", (prizes) => {
    expect(shortPrize(prizes)).toBeNull();
  });

  it("gives a length only when both times are known", () => {
    const [event] = sampleLineup(["AI"]);
    if (event === undefined) throw new Error("no samples");
    const hours = (part: Partial<typeof event>) => coverFacts({ ...event, ...part }).hours;
    expect(hours({})).toBe(48);
    // A day without times, as normalize.ts stores it (Athens, summer).
    expect(hours({ startsAt: "2027-07-01T21:00:00Z", endsAt: "2027-07-02T20:59:59Z" })).toBeNull();
    expect(hours({ unverifiedFields: ["time"] })).toBeNull();
    expect(hours({ unverifiedFields: ["end date"] })).toBeNull();
    expect(hours({ endsAt: null })).toBeNull();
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
