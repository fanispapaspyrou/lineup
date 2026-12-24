import { describe, expect, it } from "vitest";
import { INTERESTS, sampleLineup, type Interest } from "./sample-lineup.ts";

const everyPick: Interest[][] = Array.from({ length: 15 }, (_, index) =>
  INTERESTS.filter((_interest, bit) => ((index + 1) >> bit) & 1),
);

describe("sampleLineup", () => {
  it.each(everyPick)("scores and orders the samples for %s", (...picks) => {
    const lineup = sampleLineup(picks);
    const scores = lineup.map((event) => event.score);
    expect(scores).toEqual([...scores].sort((a, b) => b - a));
    for (const event of lineup) {
      const parts = event.scoreParts;
      expect(parts).not.toBeNull();
      if (parts === null) continue;
      // The punches printed on a ticket always add up to its score.
      expect(parts.fit + parts.payoff + parts.handsOn + parts.logistics).toBe(event.score);
    }
  });

  it("puts a strong match first for each single interest", () => {
    for (const interest of INTERESTS)
      expect(sampleLineup([interest])[0]?.score).toBeGreaterThanOrEqual(8);
  });
});
