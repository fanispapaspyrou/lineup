import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import type { Http } from "../http.js";
import { AwesomeMlssSource } from "./awesome-mlss.js";

const FEED_URL =
  "https://raw.githubusercontent.com/awesome-mlss/awesome-mlss/master/site/_data/summerschools.yml";
const NOW = () => new Date("2026-12-09T12:00:00Z");

class TextHttp implements Http {
  readonly requested: string[] = [];
  private readonly pages: Record<string, string>;

  constructor(pages: Record<string, string>) {
    this.pages = pages;
  }
  getText(url: string): Promise<string> {
    this.requested.push(url);
    const body = this.pages[url];
    return body === undefined
      ? Promise.reject(new Error(`unexpected ${url}`))
      : Promise.resolve(body);
  }
  getJson(url: string): Promise<unknown> {
    return this.getText(url).then((body): unknown => JSON.parse(body));
  }
}

async function recordedYaml(): Promise<string> {
  // Trimmed real file from awesome-mlss/awesome-mlss site/_data/summerschools.yml, recorded 2026-12-09.
  return readFile("fixtures/awesome-mlss/summerschools.yml", "utf8");
}

describe("AwesomeMlssSource", () => {
  it("maps recorded YAML schools, drops past ones, and sorts soonest-first", async () => {
    const http = new TextHttp({ [FEED_URL]: await recordedYaml() });
    const source = new AwesomeMlssSource(
      http,
      { name: "Awesome MLSS Summer Schools", url: FEED_URL, type: "summer_school" },
      NOW,
    );

    const { items, warnings } = await source.fetch();

    expect(warnings).toEqual([]);
    expect(http.requested).toEqual([FEED_URL]);
    // Keeps SoRAIM (Feb), GeMSS (Mar), Bumblekite (Apr); drops ssaibd2026 (June 2026, ended).
    expect(items.map((item) => [item.sourceId, item.startDate, item.endDate, item.timezone])).toEqual(
      [
        ["soraim27", "2027-02-01", "2027-02-05", "Europe/Paris"],
        ["gemss27", "2027-03-15", "2027-03-19", "Europe/Madrid"],
        ["bumblekite27", "2027-04-11", "2027-04-18", "Europe/London"],
      ],
    );

    expect(items[0]).toMatchObject({
      source: "awesome-mlss",
      sourceId: "soraim27",
      url: "https://project.inria.fr/soraim/",
      title:
        "ACM Europe Winter School on Social Robotics, Artificial Intelligence and Multimedia (SoRAIM'27)",
      type: "summer_school",
      startDate: "2027-02-01",
      endDate: "2027-02-05",
      timezone: "Europe/Paris",
      locationText: "Autrans, France",
      isOnline: false,
      accessType: "application",
      tags: ["RO", "HCI", "CV"],
      unverifiedFields: ["access"],
    });
    // Placeholder "TBA" deadline must not appear in listingText.
    expect(items[0]?.listingText).not.toContain("Application deadline:");
    expect(items[0]?.listingText).toContain("Location: Autrans, France");
    expect(items[0]?.listingText).toContain("Website: https://project.inria.fr/soraim/");
  });

  it("includes real deadlines, handles invalid timezones, warns on malformed entries and maxItems", async () => {
    const yaml = [
      "- title: Bad entry without link",
      "  start: 2027-05-01",
      "- title: Invalid calendar date",
      "  link: https://bad-date.example/",
      "  start: 2027-02-30",
      "- title: Real AI School",
      "  id: real27",
      "  link: https://real-ai.example/",
      "  start: 2027-05-01",
      "  end: 2027-05-05",
      "  deadline: '2027-02-15'",
      "  timezone: AoE",
      "  place: Online (Zoom)",
      "  sub: ML",
      "  note: null",
      "- title: Placeholder Place School",
      "  id: tba27",
      "  link: https://tba.example/",
      "  start: 2027-06-01",
      "  place: TBA",
      "- title: Third School",
      "  id: third27",
      "  link: https://third.example/",
      "  start: 2027-07-01",
      "  place: Zurich, Switzerland",
    ].join("\n");

    const http = new TextHttp({ [FEED_URL]: yaml });
    const source = new AwesomeMlssSource(
      http,
      { name: "MLSS", url: FEED_URL, maxItems: 2 },
      NOW,
    );

    const { items, warnings } = await source.fetch();

    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({
      sourceId: "real27",
      isOnline: true,
      tags: ["ML"],
    });
    expect(items[0]?.timezone).toBeUndefined();
    expect(items[0]?.listingText).toContain("Application deadline: 2027-02-15");
    expect(items[1]).toMatchObject({
      sourceId: "tba27",
      locationText: "",
      unverifiedFields: ["access", "location"],
    });
    expect(items[1]?.listingText).not.toContain("Location:");
    expect(warnings).toEqual([
      "awesome-mlss: MLSS: skipped 2 malformed entries",
      "awesome-mlss: MLSS: kept the first 2 of 3 upcoming schools",
    ]);
  });

  it("fails loudly on invalid YAML or non-list root", async () => {
    const badYaml = new TextHttp({ [FEED_URL]: "a: [1, 2" });
    await expect(
      new AwesomeMlssSource(badYaml, { name: "MLSS", url: FEED_URL }, NOW).fetch(),
    ).rejects.toThrow(/invalid YAML/);

    const wrongShape = new TextHttp({ [FEED_URL]: "error: not a list\n" });
    await expect(
      new AwesomeMlssSource(wrongShape, { name: "MLSS", url: FEED_URL }, NOW).fetch(),
    ).rejects.toThrow(/unexpected YAML shape/);
  });
});
