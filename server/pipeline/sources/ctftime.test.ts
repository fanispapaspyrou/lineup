import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { normalizeItem } from "../normalize.js";
import {
  CtftimeSource,
  ctftimeUrl,
  listingText,
  toSourceItem,
  type CtftimeEvent,
} from "./ctftime.js";
import { PageHttp } from "./page-http.js";

// The fixture's events start 11–19 December 2026.
const now = new Date("2026-12-10T18:00:00Z");

async function fetchRecorded() {
  // Trimmed real response from ctftime.org/api/v1/events, recorded 2026-12-10.
  const body = await readFile("fixtures/ctftime/upcoming.json", "utf8");
  const http = new PageHttp({ [ctftimeUrl(now)]: body });
  return { http, result: await new CtftimeSource(http, () => now).fetch() };
}

describe("CtftimeSource", () => {
  it("asks for CTFs from now to 120 days ahead", async () => {
    const { http } = await fetchRecorded();
    expect(http.requested).toEqual([
      "https://ctftime.org/api/v1/events/?limit=100&start=1796925600&finish=1807293600",
    ]);
  });

  it("maps an online CTF to a competition on its CTFtime page", async () => {
    const { result } = await fetchRecorded();
    expect(result.warnings).toEqual([]);
    const nite = result.items.find((item) => item.sourceId === "3367");
    expect(nite).toMatchObject({
      source: "ctftime",
      url: "https://ctftime.org/event/3367/",
      title: "niteCTF 2026",
      organiser: "Cryptonite",
      type: "competition",
      startDate: "2026-12-11",
      endDate: "2026-12-13",
      locationText: "Online",
      isOnline: true,
      accessType: null,
      registerUrl: "https://nitectf.cryptonitemit.in/",
      prizes: null,
      tags: ["CTF", "cybersecurity", "security", "Jeopardy"],
      unverifiedFields: ["access"],
      timezone: "UTC",
    });
    expect(nite?.listingText).toContain("Online");
    expect(nite?.listingText).toContain("Who can play: Open");
    expect(nite?.listingText).toContain("Total Prize Pool - $1500+");
  });

  it("keeps on-site CTFs with their venue and no zone, and drops prequalified finals", async () => {
    const { result } = await fetchRecorded();
    const titles = result.items.map((item) => item.title);
    expect(titles).not.toContain("Securinets CTF Finals 2026");
    expect(titles).toHaveLength(4);
    const onsite = result.items.find((item) => item.sourceId === "3532");
    expect(onsite?.isOnline).toBe(false);
    expect(onsite?.locationText).toBe("Amrita Vishwa Vidhyapeetham, Ettimadai Campus, Coimbatore");
    expect(onsite).not.toHaveProperty("timezone");
    // Academic and individual-only CTFs stay; who can play is in the listing text for extraction.
    const academic = result.items.find((item) => item.sourceId === "3505");
    expect(academic?.listingText).toContain("Who can play: Academic");
    // Soonest first.
    expect(result.items.map((item) => item.startDate)).toEqual(
      [...result.items.map((item) => item.startDate)].sort(),
    );
  });

  it("passes the scout's tech keywords and normalizes to UTC times", async () => {
    const { result } = await fetchRecorded();
    const nite = result.items.find((item) => item.sourceId === "3367");
    if (nite === undefined) throw new Error("missing niteCTF");
    const event = normalizeItem(nite);
    expect(event.timezone).toBe("UTC");
    expect(event.startsAt?.slice(0, 10)).toBe("2026-12-11");
  });

  it("skips CTFs that are already over and fails loudly on a changed format", async () => {
    const later = new Date("2026-12-15T00:00:00Z");
    const body = await readFile("fixtures/ctftime/upcoming.json", "utf8");
    const { items } = await new CtftimeSource(
      new PageHttp({ [ctftimeUrl(later)]: body }),
      () => later,
    ).fetch();
    // niteCTF (ends 13 Dec), the on-site finals and the academic and individual CTFs (12–13 Dec) are over.
    expect(items).toEqual([]);

    const broken = new PageHttp({ [ctftimeUrl(now)]: '[{"id":"x"}]' });
    await expect(new CtftimeSource(broken, () => now).fetch()).rejects.toThrow(/format changed/);
    const notList = new PageHttp({ [ctftimeUrl(now)]: '{"events":[]}' });
    await expect(new CtftimeSource(notList, () => now).fetch()).rejects.toThrow(/format changed/);
  });

  it("strips HTML from the description and uses the CTFtime page when there is no official site", () => {
    const base: CtftimeEvent = {
      id: 1,
      title: "  Tiny CTF ",
      url: "",
      ctftime_url: "https://ctftime.org/event/1/",
      start: "2027-01-10T10:00:00+00:00",
      finish: "2027-01-11T10:00:00+00:00",
      onsite: false,
      location: "",
      format: "Attack-Defense",
      restrictions: "High school",
      participants: 0,
      prizes: "",
      description: 'Hosted by <a href="https://x.test">X &amp; Y</a>.',
      organizers: [],
    };
    const item = toSourceItem(base);
    expect(item?.title).toBe("Tiny CTF");
    expect(item?.registerUrl).toBe("https://ctftime.org/event/1/");
    expect(item?.organiser).toBeNull();
    const text = listingText(base);
    expect(text).toContain("About: Hosted by X & Y .");
    expect(text).toContain("Who can play: High school");
    expect(text).not.toContain("Prizes");
    expect(text).not.toContain("Teams registered");
    expect(toSourceItem({ ...base, title: "   " })).toBeNull();
  });
});
