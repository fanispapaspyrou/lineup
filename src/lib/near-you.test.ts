import { describe, expect, it } from "vitest";
import type { FeedEvent } from "../shared/api.ts";
import { homeById } from "../shared/cities.ts";
import { nearYouPicks } from "./near-you.ts";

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

const at = (id: number, tier: FeedEvent["tier"], score: number): FeedEvent => ({
  ...base,
  id,
  tier,
  score,
});
const athens = homeById("athens");
const options = {
  home: athens,
  wantsNearby: true,
  formatFilter: null,
  minScore: 6,
  pinnedId: null,
};

describe("nearYouPicks", () => {
  // Online 9s and 8s first, the nearby ones further down (the reported case).
  const feed = [
    at(1, "online", 9),
    at(2, "online", 9),
    at(3, "online", 8),
    at(4, "local", 8),
    at(5, "online", 8),
    at(6, "local", 7),
    at(7, "local", 7),
    at(8, "local", 6),
    at(9, "abroad", 6),
  ];

  it("lifts the best three nearby 6+ events above online ones that would bury them", () => {
    expect(nearYouPicks(feed, options).map(({ id }) => id)).toEqual([4, 6, 7]);
  });

  it("stays out when the person didn't pick In person, has no city or filters one format", () => {
    expect(nearYouPicks(feed, { ...options, wantsNearby: false })).toEqual([]);
    expect(nearYouPicks(feed, { ...options, home: undefined })).toEqual([]);
    expect(nearYouPicks(feed, { ...options, formatFilter: "local" })).toEqual([]);
  });

  it("stays out when every pick is already in the first six tickets", () => {
    const nearbyFirst = [at(4, "local", 9), at(6, "local", 8), at(1, "online", 8)];
    expect(nearYouPicks(nearbyFirst, options)).toEqual([]);
    // The replay feed: a nearby 9, an online 9, a nearby 6: no row to split three events.
    const replay = [at(1, "local", 9), at(2, "online", 9), at(3, "local", 6)];
    expect(nearYouPicks(replay, options)).toEqual([]);
  });

  it("shows when the tie-break lifts one nearby event but the rest stay buried (live case)", () => {
    const live = [
      at(1, "online", 9),
      at(2, "online", 9),
      at(3, "local", 8),
      ...[10, 11, 12, 13, 14, 15, 16].map((id) => at(id, "online", 8)),
      at(4, "local", 7),
      at(5, "local", 7),
    ];
    expect(nearYouPicks(live, options).map(({ id }) => id)).toEqual([3, 4, 5]);
  });

  it("skips events under 6 and the person's own links", () => {
    const list = [
      at(1, "online", 9),
      at(9, "online", 9),
      at(10, "online", 9),
      ...[20, 21, 22].map((id) => at(id, "online", 8)),
      at(2, "local", 5),
      { ...at(4, "local", 8), addedByMe: true },
      at(5, "local", 7),
    ];
    expect(nearYouPicks(list, options).map(({ id }) => id)).toEqual([5]);
  });

  it("stays out while a just-added event is pinned to the top", () => {
    expect(nearYouPicks(feed, { ...options, pinnedId: 1 })).toEqual([]);
    // A pinned id that isn't in the list (already left) doesn't block the row.
    expect(nearYouPicks(feed, { ...options, pinnedId: 999 }).map(({ id }) => id)).toEqual([
      4, 6, 7,
    ]);
  });

  it("reads Nearby as the country for a countrywide home", () => {
    const list = [
      at(1, "online", 9),
      at(4, "online", 9),
      at(5, "online", 8),
      ...[20, 21, 22].map((id) => at(id, "online", 8)),
      at(2, "country", 7),
      at(3, "local", 7),
    ];
    const greece = { ...options, home: homeById("greece") };
    expect(nearYouPicks(list, greece).map(({ id }) => id)).toEqual([2]);
  });
});
