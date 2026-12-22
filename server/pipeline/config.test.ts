import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { DEFAULT_GLOBAL_SOURCES } from "../api/services.js";
import { ConfigError, parseScoutConfig, summarizeGlobalSources } from "./config.js";

const base = `eventTypes: [hackathon]\nkeywords: {include: [AI]}\n`;

describe("parseScoutConfig", () => {
  it("accepts the committed sources config and fills defaults", async () => {
    const config = parseScoutConfig(await readFile("config/sources.yaml", "utf8"));
    expect(config.sources.map((s) => s.kind)).toEqual([
      "devpost",
      "mlh",
      "hacktrack",
      "ctftime",
      "luma-nearby",
      "page",
      "rss",
      "github-list",
      "developers-events",
      "awesome-mlss",
      "github-list",
      "page",
      "page",
      "page",
      "page", // BEST courses
      "page", // Archimedes AI
      "rss",
      "rss",
      "page",
      "ics",
      "ics",
      "ics",
      "ics",
      "luma", // Athens Tech Circle
      ...Array<string>(3).fill("luma"), // Vibe & Build, Lovable, XenAi
      ...Array<string>(6).fill("ics"), // Hackerspace.gr and Athens developer groups
      ...Array<string>(3).fill("page"), // GDG on Campus (2), ACE AUEB
      // The TechMinistry groups in Athens.
      "ics",
      "ics",
      "ics",
      "ics",
      ...Array<string>(8).fill("ics"), // Athens ecosystem roundup
      "rss",
      "luma", // Grok Bot community
      "page", // GDG on Campus
      "ics",
      // TechMinistry groups in Thessaloniki.
      "ics",
      "ics",
      "ics",
      "ics",
      "ics",
      "ics",
      "ics",
      "ics",
      "ics",
      "rss",
      "ics",
      "ics",
      "rss",
      "ics",
      "ics",
    ]);
    expect(summarizeGlobalSources(config)).toEqual(DEFAULT_GLOBAL_SOURCES);
    expect(config.limits).toEqual({
      maxLlmCallsPerRun: 150,
      maxEscalationsPerRun: 10,
      maxFirecrawlPagesPerMonth: 500,
      maxFirecrawlPagesPerRun: 15,
    });
    expect(config.keywords.include).toContain("robotics");
    expect(config.dateWindowDays).toBe(180);
    // The broad all-field feeds read only posts that name a tech topic.
    expect(
      config.sources.filter((s) => "topicFilter" in s && s.topicFilter).map((s) => s.kind),
    ).toEqual(["rss", "page", "page", "rss", "rss", "rss", "rss", "rss"]);
    expect(config.keywords.topics).toContain("software");
    expect(config.keywords.topics).not.toContain("fellowship");
  });

  it("refuses a topic-filtered feed without topics (it would drop every post)", () => {
    const feed = `sources:\n  - {kind: rss, name: Broad, url: "https://example.org/feed", topicFilter: true}\n`;
    expect(() => parseScoutConfig(base + feed)).toThrow(/topicFilter.*topics is empty/);
    const withTopics = `eventTypes: [hackathon]\nkeywords: {include: [AI], topics: [software]}\n`;
    expect(parseScoutConfig(withTopics + feed).keywords.topics).toEqual(["software"]);
  });

  it("fills limit defaults when the block is missing", () => {
    const config = parseScoutConfig(`${base}sources: [{kind: devpost}]\n`);
    expect(config.limits.maxLlmCallsPerRun).toBe(150);
    expect(config.limits.maxEscalationsPerRun).toBe(10);
  });

  it("rejects unknown keys and bad sources with a readable error", () => {
    expect(() =>
      parseScoutConfig(`${base}sources: [{kind: luma, url: not-a-url, name: A}]\n`),
    ).toThrow(ConfigError);
    expect(() => parseScoutConfig(`${base}sources: [{kind: devpost}]\ntypo: 1\n`)).toThrow(
      ConfigError,
    );
  });

  it("gives only the position of a YAML error, never the source text (Actions logs are public)", () => {
    const text = "sources: [{kind: rss, url: https://a.org/private-token\nx: : y";
    let caught: unknown;
    try {
      parseScoutConfig(text);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(ConfigError);
    const messageText = caught instanceof Error ? caught.message : "";
    expect(messageText).toMatch(/at line \d+, column \d+/);
    expect(messageText).not.toContain("private-token");
  });

  it("takes feed sources with a required name, optional type and city, and refuses duplicates", () => {
    const config = parseScoutConfig(
      `${base}sources:\n  - {kind: luma, url: "https://api.lu.ma/ics/get?entity=calendar&id=cal-1", name: AI Athens, city: athens}\n  - {kind: rss, url: "https://example.org/feed", name: Feed, type: fellowship}\n`,
    );
    expect(config.sources).toEqual([
      {
        kind: "luma",
        url: "https://api.lu.ma/ics/get?entity=calendar&id=cal-1",
        name: "AI Athens",
        city: "athens",
        cadence: "daily",
      },
      {
        kind: "rss",
        url: "https://example.org/feed",
        name: "Feed",
        type: "fellowship",
        cadence: "daily",
      },
    ]);
    // A feed URL may hold a token, so a name is required and errors never quote the URL.
    expect(() =>
      parseScoutConfig(`${base}sources: [{kind: ics, url: "https://a.org/private-tok"}]\n`),
    ).toThrow(ConfigError);
    expect(() =>
      parseScoutConfig(
        `${base}sources: [{kind: rss, url: "https://a.org/f", name: A}, {kind: rss, url: "https://a.org/g", name: A}]\n`,
      ),
    ).toThrow(/duplicate source "rss: A"/);
    expect(() =>
      parseScoutConfig(
        `${base}sources: [{kind: rss, url: "https://a.org/tok", name: A}, {kind: rss, url: "https://a.org/tok", name: B}]\n`,
      ),
    ).toThrow(/"rss: B" repeats another feed's URL/);
    expect(() => parseScoutConfig(`${base}sources: [{kind: mlh}, {kind: mlh}]\n`)).toThrow(
      /duplicate source "mlh"/,
    );
    expect(() =>
      parseScoutConfig(
        `${base}sources: [{kind: rss, url: "https://a.org/f", name: A, city: atlantis}]\n`,
      ),
    ).toThrow(/unknown city id/);
  });
});

describe("buildSources", () => {
  it("carries the topic filter and cadence onto the built adapters and gates non-Athens cities", async () => {
    const { buildSources } = await import("./sources/index.js");
    const { cityById } = await import("../../src/shared/cities.js");
    const config = parseScoutConfig(await readFile("config/sources.yaml", "utf8"));
    const offline = (): Promise<never> => Promise.reject(new Error("offline"));
    const http = { getJson: offline, getText: offline };
    // With no active cities, Athens always runs while other Greek city sources are skipped.
    const built = buildSources(config, http, () => new Date(), [], null);
    const calendars = built.filter((s) => /^(?:ics|luma):/.test(s.name));
    expect(calendars).toHaveLength(26);
    expect(calendars.every((s) => (s.cadence ?? "daily") === "daily")).toBe(true);
    const broad = built.filter((source) => source.topicFilter === true);
    expect(broad.map((source) => source.cadence)).toEqual(Array<string>(5).fill("weekly"));
    expect(built.find((source) => source.name === "devpost")?.topicFilter).toBeUndefined();
    expect(built.some((source) => source.name.includes("Thessaloniki"))).toBe(false);

    // Once a user selects Thessaloniki, its city-scoped sources are built too.
    const thessaloniki = cityById("thessaloniki");
    if (thessaloniki === undefined) throw new Error("missing thessaloniki");
    const withSkg = buildSources(config, http, () => new Date(), [thessaloniki], null);
    expect(withSkg.some((source) => source.name.includes("AUTh ECE Events"))).toBe(true);
    expect(withSkg.some((source) => source.name.includes("Thessaloniki DevOps Meetup"))).toBe(true);
    expect(withSkg.some((source) => source.name.includes("UPatras CEID"))).toBe(false);
  });
});
