import { describe, expect, it } from "vitest";
import { MemoryStore } from "../store/memory.js";
import { duplicateKey, findDuplicates, mergeDuplicates, yearlessTitle } from "./duplicates.js";
import { NO_DETAILS, type StoredEvent } from "./types.js";

const now = new Date("2026-12-11T09:00:00.000Z");
let nextId = 1;

function stored(overrides: Partial<StoredEvent> = {}): StoredEvent {
  const id = nextId++;
  return {
    ...NO_DETAILS,
    id,
    status: "ready",
    origin: "scout",
    addedBy: null,
    source: "mlh",
    sourceId: String(id),
    canonicalUrl: `https://example.test/${String(id)}`,
    dedupeHash: null,
    title: "nwHacks",
    organiser: null,
    type: "hackathon",
    startsAt: "2027-01-16T00:00:00.000Z",
    endsAt: null,
    timezone: "UTC",
    locationText: "Vancouver, Canada",
    isOnline: false,
    scoutedCityId: null,
    accessType: null,
    registerUrl: null,
    prizes: null,
    tags: [],
    unverifiedFields: [],
    ...overrides,
  };
}

describe("yearlessTitle", () => {
  it("drops whole-word years wherever they sit, and nothing else", () => {
    expect(yearlessTitle("nwHacks 2027")).toBe("nwhacks");
    expect(yearlessTitle("DevFest 2026 Ahlen")).toBe(yearlessTitle("DevFest Ahlen 2026"));
    expect(yearlessTitle("HackX2027")).toBe("hackx2027");
    expect(yearlessTitle("2027")).toBe("");
  });
});

describe("duplicateKey", () => {
  it("compares start dates in each listing's own zone", () => {
    // 8 pm in Washington on the 22nd is the 23rd in UTC: still the same day.
    const local = stored({
      title: "Hoya Hacks 2027",
      startsAt: "2027-01-23T01:00:00.000Z",
      timezone: "America/New_York",
    });
    const utc = stored({ title: "Hoya Hacks", startsAt: "2027-01-22T00:00:00.000Z" });
    expect(duplicateKey(local)).toBe(duplicateKey(utc));
  });

  it("never keys an undated or year-only title", () => {
    expect(duplicateKey(stored({ startsAt: null }))).toBeNull();
    expect(duplicateKey(stored({ title: "2027" }))).toBeNull();
  });
});

describe("findDuplicates", () => {
  it("pairs the same name on the same day, keeping the copy with more details", () => {
    const mlh = stored({ city: "Vancouver", summary: "A student hackathon.", registerUrl: "x" });
    const devpost = stored({ source: "devpost", title: "nwHacks 2027", summary: "Longer one." });
    expect(findDuplicates([devpost, mlh])).toEqual([{ keep: mlh, drop: [devpost] }]);
  });

  it("does no fuzzy matching: similar names or other days stay apart", () => {
    const events = [
      stored({ title: "LA Hacks", startsAt: "2027-04-17T00:00:00.000Z" }),
      stored({ title: "Firebird Hacks", startsAt: "2027-04-17T00:00:00.000Z" }),
      stored({ title: "nwHacks" }),
      stored({ title: "nwHacks", startsAt: "2027-01-17T00:00:00.000Z" }),
      stored({ title: "nwHacks Workshop" }),
    ];
    expect(findDuplicates(events)).toEqual([]);
  });

  it("pairs one hackathon two sources list a day apart, only in the same named city", () => {
    const devpost = stored({ source: "devpost", title: "DeFy'27", city: "Chennai" });
    const mlh = {
      title: "DeFy'27",
      startsAt: "2027-01-16T18:30:00.000Z",
      timezone: "Asia/Kolkata",
    };
    expect(findDuplicates([devpost, stored({ ...mlh, city: "Chennai" })])).toHaveLength(1);
    expect(findDuplicates([devpost, stored({ ...mlh, city: null })])).toEqual([]);
    expect(findDuplicates([devpost, stored({ ...mlh, city: "Chennai", type: "meetup" })])).toEqual(
      [],
    );
  });

  it("keeps listings in different cities apart, but a missing city never conflicts", () => {
    const london = stored({ title: "Acme — Engineer", city: "London", country: "United Kingdom" });
    const zurich = stored({ title: "Acme — Engineer", city: "Zurich", country: "Switzerland" });
    const unknown = stored({ title: "Acme — Engineer" });
    const groups = findDuplicates([london, zurich, unknown]);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.drop).toEqual([unknown]);
    expect([london, zurich]).toContain(groups[0]?.keep);
    // Country spellings differ between sources: only the city decides.
    const mlh = stored({ title: "nwHacks", city: "Vancouver", country: "CA" });
    const devpost = stored({ title: "nwHacks 2027", city: "Vancouver", country: "Canada" });
    expect(findDuplicates([mlh, devpost])).toHaveLength(1);
  });

  it("breaks ties by fewer unverified fields, a longer summary, then the older event", () => {
    const shaky = stored({ summary: "Same", unverifiedFields: ["dates"] });
    const sure = stored({ summary: "Same" });
    expect(findDuplicates([shaky, sure])[0]?.keep).toBe(sure);
    const short = stored({ summary: "Short" });
    const long = stored({ summary: "A longer summary" });
    expect(findDuplicates([short, long])[0]?.keep).toBe(long);
    const older = stored();
    const newer = stored();
    expect(findDuplicates([newer, older])[0]?.keep).toBe(older);
  });

  it("leaves private link events and events that aren't ready alone", () => {
    const scout = stored();
    expect(findDuplicates([scout, stored({ origin: "link" })])).toEqual([]);
    expect(findDuplicates([scout, stored({ status: "closed" })])).toEqual([]);
  });
});

describe("mergeDuplicates", () => {
  it("merges the thinner copy in the store and moves its users over", async () => {
    const store = new MemoryStore();
    const insert = async (overrides: Partial<StoredEvent>, details: Partial<StoredEvent>) => {
      const {
        id: _id,
        status: _status,
        origin: _origin,
        addedBy: _addedBy,
        ...event
      } = stored(overrides);
      const id = await store.insertIfNew(event, now);
      if (id === null) throw new Error("insert failed");
      await store.applyExtraction(id, { ...event, ...NO_DETAILS, ...details }, "ready", now);
      return id;
    };
    const mlh = await insert(
      { canonicalUrl: "https://nwhacks.io/" },
      { city: "Vancouver", summary: "A student hackathon." },
    );
    const devpost = await insert(
      { source: "devpost", title: "nwHacks 2027", canonicalUrl: "https://nw.devpost.com/" },
      { summary: "A student hackathon." },
    );
    await store.forUser("alex").setStatus(devpost, "saved", now);

    expect(await mergeDuplicates(store, now)).toBe(1);
    expect((await store.getEvent(devpost))?.status).toBe("duplicate");
    expect((await store.readyEvents(now)).map((event) => event.id)).toEqual([mlh]);
    expect((await store.forUser("alex").statuses()).get(mlh)).toBe("saved");
    // Nothing left to merge on the next run.
    expect(await mergeDuplicates(store, now)).toBe(0);
  });
});
