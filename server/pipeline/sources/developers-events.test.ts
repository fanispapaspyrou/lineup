import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import type { Http } from "../http.js";
import { DevelopersEventsSource } from "./developers-events.js";

const FEED_URL = "https://developers.events/all-events.json";
const NOW = () => new Date("2026-12-09T12:00:00Z");

class MapHttp implements Http {
  readonly requested: string[] = [];
  private readonly pages: Record<string, unknown>;

  constructor(pages: Record<string, unknown>) {
    this.pages = pages;
  }
  getJson(url: string): Promise<unknown> {
    this.requested.push(url);
    const body = this.pages[url];
    return body === undefined
      ? Promise.reject(new Error(`unexpected ${url}`))
      : Promise.resolve(body);
  }
  getText(url: string): Promise<string> {
    return this.getJson(url).then((body) => JSON.stringify(body));
  }
}

async function recordedEvents(): Promise<unknown> {
  // Trimmed real response from developers.events/all-events.json, recorded 2026-12-09.
  return JSON.parse(await readFile("fixtures/developers-events/all-events.json", "utf8"));
}

describe("DevelopersEventsSource", () => {
  it("maps recorded JSON conferences, filters by location and date, and sorts soonest-first", async () => {
    const http = new MapHttp({ [FEED_URL]: await recordedEvents() });
    const source = new DevelopersEventsSource(
      http,
      {
        name: "developers.events (Europe & Online)",
        url: FEED_URL,
        type: "conference",
        locationPattern: "(greece|online|hungary)",
      },
      NOW,
    );

    const { items, warnings } = await source.fetch();

    expect(warnings).toEqual([]);
    expect(http.requested).toEqual([FEED_URL]);
    // Keeps DevFest Athens (2026-12-12), eBPF Online (2027-01-27), Devoxx Greece (2027-04-15);
    // drops BSides RDU (USA) and Craft Conf (2017, ended).
    expect(items.map((item) => [item.title, item.startDate, item.endDate, item.isOnline])).toEqual([
      ["DevFest Athens 2026", "2026-12-12", "2026-12-12", false],
      ["eBPF Security Summit Online 2027", "2027-01-27", "2027-01-27", true],
      ["Devoxx Greece", "2027-04-15", "2027-04-17", false],
    ]);

    expect(items[0]).toEqual({
      source: "developers-events",
      sourceId:
        "https://gdg.community.dev/events/details/google-gdg-athens-presents-devfest-athens-2026-1/#2026-12-12",
      url: "https://gdg.community.dev/events/details/google-gdg-athens-presents-devfest-athens-2026-1/",
      title: "DevFest Athens 2026",
      organiser: null,
      type: "conference",
      startDate: "2026-12-12",
      endDate: "2026-12-12",
      locationText: "Moschato (Greece)",
      isOnline: false,
      accessType: null,
      registerUrl:
        "https://gdg.community.dev/events/details/google-gdg-athens-presents-devfest-athens-2026-1/",
      prizes: null,
      // Language tags ("greek") are omitted; tech/topic tags plus "developer" are kept.
      tags: ["android", "ai", "cloud", "developer"],
      unverifiedFields: ["access"],
      listingText: [
        "Conference: DevFest Athens 2026",
        "Date: 2026-12-12",
        "Location: Moschato (Greece)",
        "Topics: android, ai, cloud",
        "Conference page: https://gdg.community.dev/events/details/google-gdg-athens-presents-devfest-athens-2026-1/",
      ].join("\n"),
    });
  });

  it("skips cancelled and malformed items, deduplicates URLs, and warns on maxItems cap", async () => {
    const day = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
    const http = new MapHttp({
      [FEED_URL]: [
        {
          name: "Cancelled Conf",
          date: [day("2027-01-10")],
          hyperlink: "https://cancelled.example/",
          location: "Online",
          status: "Canceled",
          tags: [],
        },
        {
          name: "Broken URL",
          date: [day("2027-01-11")],
          hyperlink: "not-a-url",
        },
        {
          name: "Absurd Epoch",
          date: [1e15],
          hyperlink: "https://farfuture.example/",
        },
        {
          name: "Later Conf",
          date: [day("2027-03-01")],
          hyperlink: "https://later.example/",
          location: "Berlin (Germany)",
          scholarship: true,
          tags: [],
        },
        {
          name: "Soonest Conf",
          date: [day("2027-01-15")],
          hyperlink: "https://soon.example/",
          location: "Online",
          tags: [],
        },
        {
          name: "Soonest Duplicate URL",
          date: [day("2027-02-01")],
          hyperlink: "https://www.soon.example",
          location: "Online",
          tags: [],
        },
      ],
    });

    const source = new DevelopersEventsSource(
      http,
      { name: "DevConfs", url: FEED_URL, maxItems: 1 },
      NOW,
    );
    const { items, warnings } = await source.fetch();

    expect(items.map((item) => item.title)).toEqual(["Soonest Conf"]);
    expect(warnings).toEqual([
      "developers-events: DevConfs: skipped 2 malformed items",
      "developers-events: DevConfs: kept the first 1 of 2 upcoming conferences",
    ]);
  });

  it("keeps a later conference in a priority place ahead of the soonest ones", async () => {
    const conf = (name: string, iso: string, location: string) => ({
      name,
      date: [Date.parse(`${iso}T00:00:00Z`)],
      hyperlink: `https://${name.toLowerCase()}.example/`,
      location,
      tags: [],
    });
    const http = new MapHttp({
      [FEED_URL]: [
        conf("Berlinconf", "2027-01-15", "Berlin (Germany)"),
        conf("Parisconf", "2027-01-16", "Paris (France)"),
        conf("Devoxx", "2027-04-15", "Athens (Greece)"),
      ],
    });
    const config = { name: "DevConfs", url: FEED_URL, maxItems: 2, priorityPattern: "greece" };
    const { items } = await new DevelopersEventsSource(http, config, NOW).fetch();
    expect(items.map((item) => item.title)).toEqual(["Berlinconf", "Devoxx"]);
  });

  it("fails loudly on an unexpected non-array JSON shape", async () => {
    const http = new MapHttp({ [FEED_URL]: { error: "maintenance" } });
    const source = new DevelopersEventsSource(http, { name: "DevConfs", url: FEED_URL }, NOW);
    await expect(source.fetch()).rejects.toThrow(/unexpected response shape/);
  });
});
