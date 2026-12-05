import { describe, expect, it } from "vitest";
import { MemoryStore } from "./memory.js";
import { loadSeedEvents, seedEvents } from "./seed.js";

describe("seed fixtures", () => {
  it("loads the six acceptance-test events and seeds them as extracted", async () => {
    const seeds = await loadSeedEvents();
    expect(seeds.map((seed) => seed.key)).toEqual(["a", "b", "c", "d", "e", "f"]);
    const store = new MemoryStore();
    const now = new Date("2026-12-01T09:00:00Z");
    const ids = await seedEvents(store, seeds, now);
    expect(ids.size).toBe(6);
    expect(await store.eventsByStatus("ready", 10)).toHaveLength(5);
    expect(await store.eventsByStatus("closed", 10)).toHaveLength(1);
    const b = await store.getEvent(ids.get("b") ?? -1);
    expect(b).toMatchObject({
      accessType: "application",
      applyDeadline: "2027-01-31T21:59:59.000Z",
      resultsDate: "2027-02-07T10:00:00.000Z",
      status: "ready",
    });
    // Seeding twice inserts nothing new.
    expect((await seedEvents(store, seeds, now)).size).toBe(0);
  });
});
