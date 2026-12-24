import { describe, expect, it } from "vitest";
import { eventCover } from "./cover.ts";
import { TYPE_LABEL } from "./feed-query.ts";

describe("eventCover", () => {
  it("draws the same cover every time for the same event", () => {
    expect(eventCover("hackathon", 42)).toEqual(eventCover("hackathon", 42));
  });

  it("has a form for every type, and one for types it has never seen", () => {
    for (const type of [...Object.keys(TYPE_LABEL), "brand-new"])
      expect(eventCover(type, 7).shapes.length).toBeGreaterThan(5);
  });

  it("varies between events of one type", () => {
    const looks = new Set(
      Array.from({ length: 12 }, (_, id) => JSON.stringify(eventCover("meetup", id))),
    );
    expect(looks.size).toBeGreaterThan(8);
  });

  it("takes sample events' negative ids", () => {
    expect(eventCover("fellowship", -3).light[0]).toMatch(/^#/);
  });
});
