import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { FakeScraper, FirecrawlFallbackHttp, ScrapeBudget } from "../firecrawl.js";
import { matchingLinks, PageSource } from "./page.js";
import { PageHttp } from "./page-http.js";

const AUEB = "https://www.aueb.gr/el/news_archive/8";
const config = {
  name: "AUEB events",
  url: AUEB,
  linkPattern: "^https://www\\.aueb\\.gr/el/content/",
  type: "conference" as const,
};

describe("PageSource", () => {
  it("turns the matching links of a recorded page into event candidates", async () => {
    // AUEB's "Conferences, days, talks" announcements, recorded 2026-12-05 (links only).
    const html = await readFile("fixtures/page/aueb-news-8.html", "utf8");
    const { items, warnings } = await new PageSource(
      new PageHttp({ [AUEB]: html }),
      config,
      null,
    ).fetch();

    expect(items.length).toBeGreaterThan(5);
    expect(items.length).toBeLessThanOrEqual(40);
    expect(warnings).toEqual([expect.stringMatching(/kept the first 40 of \d+ links/)]);
    expect(items.every((item) => item.url.startsWith("https://www.aueb.gr/el/content/"))).toBe(
      true,
    );
    expect(items[0]).toEqual({
      source: "page",
      sourceId: items[0]?.url,
      url: expect.stringMatching(
        /^https:\/\/www\.aueb\.gr\/el\/content\/ekthesi-programmaton/,
      ) as unknown,
      title: expect.stringMatching(/^Έκθεση προγραμμάτων σπουδών/) as unknown,
      organiser: null,
      type: "conference",
      startDate: null,
      endDate: null,
      locationText: "",
      isOnline: false,
      accessType: null,
      registerUrl: null,
      prizes: null,
      tags: [],
      unverifiedFields: ["dates", "location", "access"],
    });
    // Titles are decoded; the link text names the type when it can.
    const conference = items.find((item) => item.title.startsWith("2nd AUEB Statistical"));
    expect(conference?.title).toContain("Data Science & Economics Conference");
    expect(conference?.type).toBe("conference");
  });

  it("titles a link that wraps a whole card by the card's own name", () => {
    const html = `
      <a class="event-card" href="/e/1"><p class="event-card-name">Engineering Smart Cities</p>
        <p class="event-card-place">Athens, Greece</p><p>18 - 26 April 2027</p></a>
      <a href="/e/2"><h3>Robotics for everyone</h3><p>Read more</p></a>
      <a href="/e/3"><span class="name">Short</span> The rest of a long plain title</a>`;
    expect(matchingLinks(html, AUEB, /\/e\//).map((link) => link.title)).toEqual([
      "Engineering Smart Cities",
      "Robotics for everyone",
      "Short The rest of a long plain title",
    ]);
  });

  it("ignores short menu links, other sites and the page itself", () => {
    const html = `
      <a href="/e/news">News</a>
      <a href="https://other.example/e/1">An event on another site entirely</a>
      <a href="${AUEB}">A link back to this very listing page</a>
      <a href="/e/1#top">Spring Hackathon 2027 &amp; demo day</a>
      <a href="/e/1">Spring Hackathon 2027, again (second link)</a>`;
    expect(
      matchingLinks(html, "https://site.example/list", /^https:\/\/site\.example\/e\//),
    ).toEqual([{ url: "https://site.example/e/1", title: "Spring Hackathon 2027 & demo day" }]);
  });

  it("drops screen-reader hints such as '(opens in a new tab)' from titles", () => {
    const html = `
      <a href="/e/1">Looking forward to AI Hackathon Greece 2027! (opens in a new tab)</a>
      <a href="/e/2">Spring School on Robotics <span class="sr-only">Opens in new window</span></a>
      <a href="/e/3">Summer Data Challenge (Link is external)</a>
      <a href="/e/4">(opens in a new tab)</a>
      <a href="/e/5">Workshop on external links and citations</a>
      <a href="/e/6">External Link Prediction Workshop 2027</a>
      <a href="/e/7">Masterclass: the shop that opens in new window displays</a>`;
    expect(
      matchingLinks(html, "https://site.example/list", /^https:\/\/site\.example\/e\//),
    ).toEqual([
      { url: "https://site.example/e/1", title: "Looking forward to AI Hackathon Greece 2027!" },
      { url: "https://site.example/e/2", title: "Spring School on Robotics" },
      { url: "https://site.example/e/3", title: "Summer Data Challenge" },
      { url: "https://site.example/e/5", title: "Workshop on external links and citations" },
      { url: "https://site.example/e/6", title: "External Link Prediction Workshop 2027" },
      {
        url: "https://site.example/e/7",
        title: "Masterclass: the shop that opens in new window displays",
      },
    ]);
  });

  it("fails loudly when no link matches (site changed or wrong pattern)", async () => {
    const source = new PageSource(new PageHttp({ [AUEB]: "<p>empty</p>" }), config, null);
    await expect(source.fetch()).rejects.toThrow(/no links match/);
  });

  it("renders through Firecrawl when asked, and needs it", async () => {
    const settings = new Map<string, string>();
    const budget = new ScrapeBudget(
      {
        getSetting: (key) => Promise.resolve(settings.get(key) ?? null),
        saveSetting: (key, value) => Promise.resolve(void settings.set(key, value)),
      },
      { perMonth: 10, perRun: 10 },
      () => new Date("2026-12-05T00:00:00Z"),
    );
    const scraper = new FakeScraper({
      [AUEB]: `<a href="/el/content/x">Startup competition for students 2027</a>`,
    });
    const renderer = new FirecrawlFallbackHttp(new PageHttp({}), scraper, budget);
    const rendered = { ...config, render: true };
    const { items } = await new PageSource(new PageHttp({}), rendered, renderer).fetch();
    expect(items.map((item) => item.title)).toEqual(["Startup competition for students 2027"]);
    await expect(new PageSource(new PageHttp({}), rendered, null).fetch()).rejects.toThrow(
      /needs FIRECRAWL_API_KEY/,
    );
  });

  it("reads unquoted links, and titles named by the URL when the link only says View details", () => {
    const minified =
      "<h3><a href=/ennovation/>εnnovation Competition</a></h3><a href=https://www.hackathongreece.ai target=_blank>Looking forward to AI Hackathon Greece 2027!</a>";
    expect(
      matchingLinks(
        minified,
        "https://ace.aueb.gr/",
        /^https:\/\/(?:www\.hackathongreece\.ai|ace\.aueb\.gr\/ennovation)\/?$/,
      ),
    ).toEqual([
      { url: "https://ace.aueb.gr/ennovation/", title: "εnnovation Competition" },
      {
        url: "https://www.hackathongreece.ai/",
        title: "Looking forward to AI Hackathon Greece 2027!",
      },
    ]);
    const card =
      '<strong>BIOHackathon</strong><a href="https://gdg.community.dev/events/details/google-gdg-athens-presents-ai-amp-biohackathon-2027/">View details</a>';
    expect(
      matchingLinks(
        card,
        "https://gdg.community.dev/gdg-athens/",
        /\/events\/details\/[^/?#]+-presents-(?<title>[^/?#]+)\/?$/,
      ).map((link) => link.title),
    ).toEqual(["ai & biohackathon 2027"]);
    expect(
      matchingLinks(
        '<a href="/events/details/x-presents-devfest-2027">View details</a>',
        "https://gdg.community.dev/gdg-athens/",
        /-presents-(?<title>[^/?#]+)$/,
      ).map((link) => link.title),
    ).toEqual(["devfest 2027"]);
  });
});
