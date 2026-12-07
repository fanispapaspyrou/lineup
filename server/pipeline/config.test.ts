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
      "luma-nearby",
      "page",
      "rss",
      "rss",
      "github-list",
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
