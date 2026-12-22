import { titleMatching } from "./page.js";
import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { CITIES, cityById } from "../../src/shared/cities.js";
import { parseScoutConfig, type ScoutConfig } from "./config.js";
import { applyRules } from "./filter.js";
import {
  canonicalUrl,
  cleanLink,
  containsPhrase,
  dedupeHash,
  locationTier,
  matchCity,
  normalizeItem,
  publicUrl,
} from "./normalize.js";
import type { SourceItem } from "./types.js";

const criteria: ScoutConfig = parseScoutConfig(`
keywords: { include: [AI, robotics], exclude: [crypto] }
eventTypes: [hackathon]
dateWindowDays: 90
sources: [{ kind: devpost }]
`);

function city(id: string) {
  const found = cityById(id);
  if (found === undefined) throw new Error(`no city ${id}`);
  return found;
}

const now = new Date("2026-12-01T09:00:00Z");

function item(overrides: Partial<SourceItem> = {}): SourceItem {
  return {
    source: "devpost",
    sourceId: "1",
    url: "https://a.devpost.com/",
    title: "AI Hackathon",
    organiser: "Org",
    type: "hackathon",
    startDate: "2026-12-10",
    endDate: "2026-12-12",
    locationText: "Online",
    isOnline: true,
    accessType: "open",
    registerUrl: "https://a.devpost.com/",
    prizes: null,
    tags: [],
    unverifiedFields: [],
    ...overrides,
  };
}

describe("canonicalUrl", () => {
  it("drops tracking params, hash, www and trailing slash; upgrades to https", () => {
    expect(canonicalUrl("http://WWW.Example.com/events/x/?utm_source=a&b=2&a=1#top")).toBe(
      "https://example.com/events/x?a=1&b=2",
    );
    expect(canonicalUrl("https://kiroween.devpost.com/")).toBe("https://kiroween.devpost.com/");
  });
});

describe("links people open", () => {
  it("cleans tracking but keeps the host and scheme the page wrote", () => {
    expect(cleanLink("https://WWW.Example.com/apply/?utm_source=a&b=2&a=1#form")).toBe(
      "https://www.example.com/apply?a=1&b=2",
    );
    expect(cleanLink("http://old.example.gr/apply")).toBe("http://old.example.gr/apply");
  });

  it("opens the event page with the spelling its registration link shows", () => {
    const canonical = "https://nldl.org/school";
    const open = (registerUrl: string | null) =>
      publicUrl({ canonicalUrl: canonical, registerUrl });
    expect(open(null)).toBe(canonical);
    expect(open("https://www.nldl.org/school/")).toBe("https://www.nldl.org/school/");
    expect(open("https://www.nldl.org/register")).toBe("https://www.nldl.org/school");
    expect(open("https://forms.example/x")).toBe(canonical);
    expect(open("not a url")).toBe(canonical);
  });
});

describe("containsPhrase", () => {
  it("matches whole words only, ignoring case and accents", () => {
    expect(containsPhrase("Machine Learning/AI", "ai")).toBe(true);
    expect(containsPhrase("Said the maintainer", "AI")).toBe(false);
    expect(containsPhrase("Αθήνα, Ελλάδα", "αθηνα")).toBe(true);
  });
});

describe("dedupeHash", () => {
  it("ignores case and punctuation in title and organiser", () => {
    expect(dedupeHash("AI Hack!", "2026-12-10", "Org")).toBe(
      dedupeHash("ai hack", "2026-12-10", "ORG"),
    );
    expect(dedupeHash("AI Hack", "2026-12-10", "Org")).not.toBe(
      dedupeHash("AI Hack", "2026-12-11", "Org"),
    );
  });
});

describe("locationTier", () => {
  const home = { ...city("athens"), aliases: [] };
  it.each([
    [{ isOnline: true, locationText: "Online" }, "online", true],
    [{ isOnline: false, locationText: "Athens, Greece" }, "local", true],
    [{ isOnline: false, locationText: "Thessaloniki, Greece" }, "country", true],
    [{ isOnline: false, locationText: "Berlin, Germany" }, "abroad", true],
    [{ isOnline: false, locationText: "Athens, GA" }, "local", false],
    [{ isOnline: false, locationText: "Athens, Georgia, United States" }, "abroad", true],
    [{ isOnline: false, locationText: "Athens, OH, USA" }, "abroad", true],
    [{ isOnline: false, locationText: "Athens, Ohio, U.S." }, "abroad", true],
    [{ isOnline: false, locationText: "Athens, Attica" }, "local", false],
    [{ isOnline: false, locationText: "Athens, Turkey" }, "abroad", true],
    // Country words inside an Athens address or sentence are not a country.
    [{ isOnline: false, locationText: "Join us in Athens" }, "local", false],
    [{ isOnline: false, locationText: "Athens, Panama Street" }, "local", false],
    [{ isOnline: false, locationText: "Athens, Chad Hall" }, "local", false],
    [{ isOnline: false, locationText: "Athens; also online from Italy" }, "local", false],
    [{ isOnline: false, locationText: "Athens, Attica (U.S. Embassy)" }, "local", false],
  ] as const)("%j → %s", (input, tier, certain) => {
    expect(locationTier(input, home)).toEqual({ tier, certain });
  });
});

describe("locationTier with city aliases", () => {
  const home = city("athens");
  it.each([
    ["WHEN Hub, Sokratous 29, Athina 105 52, Greece", "local", true],
    ["Glyfada, Greece", "local", true],
    ["Patras, Greece", "country", true],
  ] as const)("%s → %s", (locationText, tier, certain) => {
    expect(locationTier({ isOnline: false, locationText }, home)).toEqual({ tier, certain });
  });
});

describe("matchCity", () => {
  it.each([
    ["Athens, Greece", "athens"],
    ["Glyfada, Greece", "athens"],
    ["Marousi, Athens, Greece", "athens"],
    ["Berlin, Germany", null], // Athens-only right now
    ["Athens, GA", null], // a city name alone is ambiguous
    ["Thessaloniki, Greece", "thessaloniki"],
  ] as const)("%s → %s", (locationText, id) => {
    expect(matchCity({ isOnline: false, locationText })?.id ?? null).toBe(id);
  });

  it("never matches online events and covers every curated city", () => {
    expect(matchCity({ isOnline: true, locationText: "Athens, Greece" })).toBeNull();
    for (const each of CITIES) {
      expect(
        matchCity({ isOnline: false, locationText: `${each.name}, ${each.country}` })?.id,
      ).toBe(each.id);
    }
  });

  it.each([
    ["Θεσσαλονίκη, Ελλάδα", "thessaloniki"],
    ["Πάτρα, Ελλάδα", "patras"],
    ["Ηράκλειο, Ελλάδα", "heraklion"],
    ["Ιωάννινα, Ελλάδα", "ioannina"],
    ["Λάρισα, Ελλάδα", "larissa"],
    ["Βόλος, Ελλάδα", "volos"],
    ["Larissa, Texas, United States", null],
    ["Patras", null],
  ] as const)("Greek spelling or ambiguity: %s → %s", (locationText, id) => {
    expect(matchCity({ isOnline: false, locationText })?.id ?? null).toBe(id);
  });
});

describe("normalizeItem", () => {
  it("reads date-only in-person listings of a scouted city in its zone, flagged", () => {
    const event = normalizeItem(
      item({ scoutedCityId: "athens", isOnline: false, locationText: "Somewhere downtown" }),
    );
    expect(event.startsAt).toBe("2026-12-09T22:00:00.000Z");
    expect(event.endsAt).toBe("2026-12-12T21:59:59.000Z");
    expect(event.timezone).toBe("Europe/Athens");
    expect(event.scoutedCityId).toBe("athens");
    expect(event.unverifiedFields).toEqual(expect.arrayContaining(["time", "timezone"]));
  });

  it("uses a zone the source states, unflagged, even for online events", () => {
    const event = normalizeItem(item({ scoutedCityId: "athens", timezone: "America/New_York" }));
    expect(event.timezone).toBe("America/New_York");
    expect(event.startsAt).toBe("2026-12-10T05:00:00.000Z");
    expect(event.unverifiedFields).not.toContain("timezone");
  });

  it("never gives an online event the scouted city's zone", () => {
    const event = normalizeItem(item({ scoutedCityId: "athens" }));
    expect(event.timezone).toBe("UTC");
    expect(event.unverifiedFields).toContain("timezone");
  });

  it("uses UTC and flags the timezone for other sources' online events", () => {
    const event = normalizeItem(item());
    expect(event.timezone).toBe("UTC");
    expect(event.scoutedCityId).toBeNull();
    expect(event.unverifiedFields).toEqual(expect.arrayContaining(["time", "timezone"]));
  });

  it("uses a curated city's zone when the location names it, still flagged", () => {
    const event = normalizeItem(item({ isOnline: false, locationText: "Athens, Greece" }));
    expect(event.timezone).toBe("Europe/Athens");
    expect(event.unverifiedFields).toEqual(expect.arrayContaining(["time", "timezone"]));
  });
});

describe("applyRules", () => {
  const rule = (overrides: Partial<SourceItem>) =>
    applyRules(normalizeItem(item(overrides)), criteria, now);

  it("keeps a matching upcoming event", () => {
    expect(rule({})).toEqual({ keep: true });
  });

  it.each([
    [{ type: "conference" as const }, /type/],
    [{ title: "AI x Crypto" }, /excluded keyword "crypto"/],
    [{ title: "Blockchain Hack" }, /no include keyword/],
    [{ startDate: "2026-11-01", endDate: "2026-11-30" }, /ended/],
    [{ startDate: "2027-06-01", endDate: "2027-06-02" }, /window/],
  ])("drops %j", (overrides, reason) => {
    const result = rule(overrides);
    expect(result.keep).toBe(false);
    if (!result.keep) expect(result.reason).toMatch(reason);
  });

  it("recovers Athens community titles without opening the global filter", async () => {
    const config = parseScoutConfig(await readFile("config/sources.yaml", "utf8"));
    for (const title of [
      "Codex Community Meetup",
      "Laravel Greece",
      "WordPress plugin",
      "Feel the AGI",
      "Agentic System",
      "Stripe Community Athens",
      "Vibe & Build vol.X",
      "Flutter Athens",
      "DevFest Athens",
      "GDG Athens",
      "BrowserStack QA Athens",
    ]) {
      const listing = item({ title, type: "meetup", organiser: null });
      expect(
        applyRules(normalizeItem({ ...listing, scoutedCityId: "athens" }), config, now).keep,
        title,
      ).toBe(true);
      expect(
        applyRules(normalizeItem({ ...listing, scoutedCityId: "patras" }), config, now).keep,
        title,
      ).toBe(false);
    }
  });

  it("drops stale Athens university archive dates but keeps future, ambiguous and multi-date notices", () => {
    const keep = (title: string) =>
      rule({ title, source: "page", scoutedCityId: "athens", startDate: null, endDate: null }).keep;
    for (const date of [
      "23-24/5/22",
      "6-10 July 2026",
      "July 6–10, 2026",
      "20 Νοεμβρίου 2026",
      "15/04/2026",
    ])
      expect(keep("AI lecture " + date), date).toBe(false);
    for (const date of [
      "12/04/2026",
      "Data Science 2 Marketing 2026",
      "20 Δεκεμβρίου 2026",
      "27 November 2026",
      "4 July",
      "September 2026",
      "2026-2027",
      "Nov 12, 2026 to Dec 20, 2026",
      "6/7/2026 and 7/8/2027",
    ])
      expect(keep("AI lecture " + date), date).toBe(true);
  });

  it("keeps Meetup groups whose calendar name is their only tech word (committed config)", async () => {
    const committed = parseScoutConfig(await readFile("config/sources.yaml", "utf8"));
    const meetup = (organiser: string, title = "Monthly meetup #12") =>
      applyRules(normalizeItem(item({ type: "meetup", title, organiser })), committed, now).keep;
    for (const group of [
      "Athens Ruby Meetup",
      "Thessaloniki not-only Java Meetup Group",
      "Thessaloníki .NET Meetup",
      "Thessaloníki ReactJS Meetup",
      "UX Thessaloniki Meetup",
    ]) {
      expect(meetup(group), group).toBe(true);
    }
    // ".NET" is matched only as "NET Meetup": the bare word means something else.
    expect(meetup("Green Athens", "Net zero breakfast")).toBe(false);
  });

  it("drops running clubs by phrase, never tech titles that say 'running' or 'sprint' (committed config)", async () => {
    const committed = parseScoutConfig(await readFile("config/sources.yaml", "utf8"));
    const keep = (overrides: Partial<SourceItem>) =>
      applyRules(normalizeItem(item(overrides)), committed, now);
    // Seen on luma-nearby Athens and the Athens Tech Circle calendar.
    for (const [title, organiser] of [
      ["Founders Running Club :: Athens - 5KM Run", "Founders Running Club"],
      ["5KM Morning Run & Coffee | Thessaloniki Innovation Festival", "Athens Tech Circle"],
      ["Startup Run Club: Sunday 10K Run", "Athens Startups"],
    ] as const) {
      const result = keep({ type: "meetup", title, organiser });
      expect(result.keep, title).toBe(false);
      if (!result.keep) expect(result.reason).toMatch(/excluded keyword/);
    }
    for (const [title, type] of [
      ["Running LLMs locally with Ollama", "meetup"],
      ["AI design sprint for startups", "meetup"],
      ["Sprint planning with AI agents: hackathon", "hackathon"],
      ["Running Kubernetes in production — Athens Kubernetes Meetup", "meetup"],
    ] as const) {
      expect(keep({ type, title, organiser: "Athens AI Meetup" }).keep, title).toBe(true);
    }
    // SALTO-YOUTH's digital trainings (a broad feed: topic filter on).
    const salto = applyRules(
      normalizeItem(
        item({
          type: "erasmus",
          title: "Digital youth work: AI tools for youth workers",
          organiser: "SALTO-YOUTH",
          tags: ["digital", "youth"],
        }),
      ),
      committed,
      now,
      { topicFilter: true },
    );
    expect(salto.keep).toBe(true);
  });

  it("reads a broad feed's post only when it names a tech topic", () => {
    const broad: ScoutConfig = {
      ...criteria,
      eventTypes: ["hackathon", "fellowship"],
      keywords: { include: ["fellowship"], exclude: [], topics: ["software", "AI"] },
    };
    const post = (overrides: Partial<SourceItem>) =>
      applyRules(normalizeItem(item({ type: "fellowship", ...overrides })), broad, now, {
        topicFilter: true,
      });
    // Before: "fellowship" alone was enough; now a public-policy fellowship is skipped for free.
    expect(
      applyRules(
        normalizeItem(item({ type: "fellowship", title: "Public Policy Fellowship" })),
        broad,
        now,
      ),
    ).toEqual({ keep: true });
    expect(post({ title: "Public Policy Fellowship" })).toEqual({
      keep: false,
      reason: "broad feed post names no tech topic",
    });
    expect(post({ title: "Open Source Software Fellowship" })).toEqual({ keep: true });
    expect(post({ title: "Fellowship", tags: ["AI"] })).toEqual({ keep: true });
    expect(
      post({
        title: "Young Leaders Fellowship",
        listingText: "Post: ...\nBuild software for NGOs.",
      }),
    ).toEqual({ keep: true });
    // Plurals count; words inside link URLs (a Google Form) don't.
    expect(post({ title: "Software Hackathons for Students" })).toMatchObject({ keep: true });
    expect(
      post({
        title: "Agriculture Scholarship",
        listingText:
          "Links in the post: https://docs.google.com/forms/ai-software\nFarming grants.",
      }),
    ).toMatchObject({ keep: false });
  });

  it("matches keywords in tags and keeps events whose dates are unknown", () => {
    expect(
      rule({ title: "Winter Build", tags: ["Robotics"], startDate: null, endDate: null }),
    ).toEqual({
      keep: true,
    });
  });

  it("counts the event type as an include keyword, but never as an exclude one", () => {
    const byType = (include: string[], exclude: string[], overrides: Partial<SourceItem>) => {
      const typed: ScoutConfig = {
        ...criteria,
        eventTypes: ["hackathon", "summer_school", "conference"],
        keywords: { include, exclude, topics: [] },
      };
      return applyRules(normalizeItem(item(overrides)), typed, now);
    };
    // Title has no include word, but the event is a hackathon.
    expect(byType(["hackathon"], [], { title: "DeltaHacks 12" })).toEqual({ keep: true });
    // Multi-word types match with spaces ("summer_school" → "summer school").
    expect(
      byType(["summer school"], [], { title: "IIASA Young Scientists", type: "summer_school" }),
    ).toEqual({ keep: true });
    // Another type does not match.
    expect(byType(["hackathon"], [], { title: "Policy Forum", type: "conference" }).keep).toBe(
      false,
    );
    // Excluding a type's name does not drop the type.
    expect(byType(["AI"], ["hackathon"], { title: "AI Build Night" })).toEqual({ keep: true });
  });

  it("keeps an open hackathon that started before today but ends later", () => {
    expect(rule({ startDate: "2026-11-01", endDate: "2026-12-20" })).toEqual({ keep: true });
  });

  it("drops undated archive items whose title names only a past year, but keeps ranges and prizes", () => {
    expect(
      rule({
        title: "Tech and the City AUEB 2022, το μεγάλο φοιτητικό event AI",
        startDate: null,
        endDate: null,
      }),
    ).toEqual({ keep: false, reason: "past year in title" });
    expect(rule({ title: "AI Summit 2022.", startDate: null, endDate: null })).toEqual({
      keep: false,
      reason: "past year in title",
    });
    expect(rule({ title: "AUEB AI Seminars 2025-2026", startDate: null, endDate: null })).toEqual({
      keep: true,
    });
    expect(rule({ title: "AUEB AI Seminars 2025-26", startDate: null, endDate: null })).toEqual({
      keep: true,
    });
    expect(
      rule({ title: "AI Hackathon with €2024 prizes", startDate: null, endDate: null }),
    ).toEqual({ keep: true });
    expect(rule({ title: "AI Hackathon — 2000€ prize", startDate: null, endDate: null })).toEqual({
      keep: true,
    });
    expect(
      rule({ title: "AI Hackathon — 2000 EUR grant", startDate: null, endDate: null }),
    ).toEqual({ keep: true });
  });
});

describe("titleMatching", () => {
  it("takes the page's own name only when it is the same event", () => {
    const named = (title: string, known: string) =>
      titleMatching(`<meta property="og:title" content="${title}">`, known);
    expect(named("DevFest 2027 · Athens | Google Developer Groups", "devfest 2027 athens")).toBe(
      "DevFest 2027 · Athens",
    );
    expect(named("Study Jam | Cloud Track", "study jam cloud track")).toBe(
      "Study Jam | Cloud Track",
    );
    expect(named("The Rise of Agents: ADK, A2A | GDG", "the rise of agents adk a2a 4")).toBe(
      "The Rise of Agents: ADK, A2A",
    );
    expect(named("Google Developer Groups", "devfest 2027")).toBeNull();
  });
});
