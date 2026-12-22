import { describe, expect, it } from "vitest";
import type { Http } from "../http.js";
import { GithubListSource, parseGithubList } from "./github-list.js";

const SAMPLE_MD = `## 2027 International SWE Internships

### FAANG+

| Company | Position | Location | Posting | Age |
|---|---|---|---|---|
| <a href="https://www.uber.com"><strong>Uber</strong></a> | 2027 Software Engineering Internship - Chile | Santiago, Chile | <a href="https://www.uber.com/careers/305814"><img alt="Apply"/></a> | 2d |
| <a href="https://www.apple.com"><strong>Apple</strong></a> | Software Engineering Intern - Creativity Apps | Copenhagen, Denmark | <a href="https://jobs.apple.com/en-us/details/200695425"><img alt="Apply"/></a> | 6d |
| ↳ | Internship - Software Development Engineer | Munich, Germany | <a href="https://jobs.apple.com/en-us/details/200695453"><img alt="Apply"/></a> | 6d |
| <a href="https://www.amazon.com"><strong>Amazon</strong></a> | 2027 SWE Intern - AWS EC2 | Berlin, Germany | 🔒 | 10d |
| ↳ | 2027 SWE Intern - S3 | Berlin, Germany | <a href="https://www.amazon.jobs/jobs/10615429/apply"><img alt="Apply"/></a> | 9d |
| **[DeepMind](https://deepmind.google)** | Research Intern - ML | Remote - Europe | [Apply](https://deepmind.google/careers/intern-2027) | 1d |
`;

const fakeHttp = (text: string): Http => ({
  getJson: () => Promise.reject(new Error("unused")),
  getText: () => Promise.resolve(text),
});

describe("parseGithubList", () => {
  it("parses HTML and Markdown links, inherits ↳ company names, and skips closed 🔒 rows", () => {
    const rows = parseGithubList(SAMPLE_MD);
    expect(rows).toEqual([
      {
        company: "Uber",
        position: "2027 Software Engineering Internship - Chile",
        location: "Santiago, Chile",
        url: "https://www.uber.com/careers/305814",
        age: "2d",
      },
      {
        company: "Apple",
        position: "Software Engineering Intern - Creativity Apps",
        location: "Copenhagen, Denmark",
        url: "https://jobs.apple.com/en-us/details/200695425",
        age: "6d",
      },
      {
        company: "Apple",
        position: "Internship - Software Development Engineer",
        location: "Munich, Germany",
        url: "https://jobs.apple.com/en-us/details/200695453",
        age: "6d",
      },
      {
        company: "Amazon",
        position: "2027 SWE Intern - S3",
        location: "Berlin, Germany",
        url: "https://www.amazon.jobs/jobs/10615429/apply",
        age: "9d",
      },
      {
        company: "DeepMind",
        position: "Research Intern - ML",
        location: "Remote - Europe",
        url: "https://deepmind.google/careers/intern-2027",
        age: "1d",
      },
    ]);
  });
});

describe("GithubListSource", () => {
  it("filters by locationPattern, caps to maxItems, and populates rich listingText", async () => {
    const source = new GithubListSource(fakeHttp(SAMPLE_MD), {
      name: "International SWE Internships",
      url: "https://raw.githubusercontent.com/org/repo/main/INTERN_INTL.md",
      type: "internship",
      locationPattern: "(germany|denmark|europe|remote)",
      maxItems: 2,
    });
    const result = await source.fetch();
    expect(result.items).toHaveLength(2);
    expect(result.warnings).toEqual([
      "github-list: International SWE Internships: kept the first 2 of 4 matching rows",
    ]);
    expect(result.items[0]).toMatchObject({
      source: "github-list",
      title: "Apple — Software Engineering Intern - Creativity Apps",
      organiser: "Apple",
      type: "internship",
      locationText: "Copenhagen, Denmark",
      isOnline: false,
      url: "https://jobs.apple.com/en-us/details/200695425",
    });
    expect(result.items[0]?.listingText).toContain("Company / Organiser: Apple");
    expect(result.items[1]?.title).toBe("Apple — Internship - Software Development Engineer");
  });

  it("never cuts rows in priority places, however long the list is", async () => {
    const row = (place: string, n: number) =>
      `| Co${String(n)} | Software Intern ${String(n)} | ${place} | [Apply](https://jobs.example/${String(n)}) | Dec 21 |`;
    const markdown = [
      "| Company | Position | Location | Apply | Date |",
      "| --- | --- | --- | --- | --- |",
      row("Berlin, Germany", 1),
      row("Paris, France", 2),
      row("Madrid, Spain", 3),
      row("Αθήνα, Greece", 4),
    ].join("\n");
    const source = new GithubListSource(fakeHttp(markdown), {
      name: "EU",
      url: "https://raw.githubusercontent.com/org/repo/main/README.md",
      priorityPattern: "(greece|athens)",
      maxItems: 2,
    });
    const { items } = await source.fetch();
    expect(items.map((item) => item.locationText)).toEqual(["Berlin, Germany", "Αθήνα, Greece"]);
  });

  it("marks remote rows as online", async () => {
    const source = new GithubListSource(fakeHttp(SAMPLE_MD), {
      name: "Remote List",
      url: "https://raw.githubusercontent.com/org/repo/main/INTERN_INTL.md",
      locationPattern: "remote",
    });
    const result = await source.fetch();
    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.isOnline).toBe(true);
  });
});
