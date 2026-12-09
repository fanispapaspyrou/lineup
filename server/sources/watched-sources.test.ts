import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { OPPORTUNITY_TYPES, type ProfileInput } from "../../src/shared/profile.js";
import type { ScoutConfig } from "../pipeline/config.js";
import type { EnrichStats } from "../pipeline/enrich.js";
import { HttpError, type Http } from "../pipeline/http.js";
import { type LlmClient, type LlmRequest, type LlmResponse } from "../pipeline/llm.js";
import { UnsafeUrlError } from "../pipeline/safe-http.js";
import { buildFeed } from "../scoring/feed.js";
import { profileHash } from "../scoring/match.js";
import { MemoryStore } from "../store/memory.js";
import {
  addWatchedSource,
  DAILY_SOURCE_ADDS,
  detectStructuredFeed,
  matchesOpportunitySignal,
  MAX_CUSTOM_SOURCE_FAILURES,
  MAX_WATCHED_SOURCES,
  pollCustomSources,
  type WatchedSourceDeps,
} from "./watched-sources.js";

const now = new Date("2026-12-05T10:00:00.000Z");

const sampleProfile: ProfileInput = {
  displayName: "Eleni",
  age: 21,
  cityId: "athens",
  stage: "undergrad",
  opportunityTypes: [...OPPORTUNITY_TYPES],
  formats: ["local", "online"],
  interests: ["ai", "software"],
  goals: "Find scholarships and hackathons in Athens",
  socialUrl: null,
  showGoing: false,
  digestFrequency: "weekly",
};

const eventHtml = readFileSync("fixtures/replay-app/pages/robotics-summit.html", "utf8");
const recordedExtraction = JSON.parse(
  readFileSync("fixtures/replay-app/llm/extract-robotics-summit.json", "utf8"),
) as { output: Record<string, unknown> };

const AUEB_PAGE_URL = "https://aueb.example.test/announcements";
const AUEB_HTML = `<!doctype html>
<html>
  <head><title>AUEB CS Announcements</title></head>
  <body>
    <h1>Department Announcements</h1>
    <ul>
      <li><a href="/news/exam-room-change">Αλλαγή αίθουσας εξέτασης Μαθηματικών</a></li>
      <li><a href="/news/office-hours">Secretariat office hours for December</a></li>
      <li><a href="https://example.test/events/robotics-summit">Πρόσκληση: Robotics Summit &amp; Υποτροφίες 2027</a></li>
    </ul>
  </body>
</html>`;

const SAMPLE_RSS = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
  <title>AUEB Informatics Feed</title>
  <item>
    <title>Αλλαγή αίθουσας εξέτασης</title>
    <link>https://aueb.example.test/admin/1</link>
  </item>
  <item>
    <title>Erasmus+ Summer School Call 2027</title>
    <link>https://example.test/events/robotics-summit</link>
    <description>Apply for the 2027 international summer school.</description>
  </item>
</channel></rss>`;

const SAMPLE_ICS = `BEGIN:VCALENDAR
VERSION:2.0
X-WR-CALNAME:Athens Tech Calendar
BEGIN:VEVENT
UID:evt-1@example.test
SUMMARY:Athens AI Meetup
URL:https://example.test/events/robotics-summit
DTSTART:20270313T100000Z
END:VEVENT
END:VCALENDAR`;

class FakeHttp implements Http {
  readonly requested: string[] = [];
  private readonly respond: (url: string) => string;

  constructor(respond: (url: string) => string) {
    this.respond = respond;
  }

  getJson(): Promise<unknown> {
    return Promise.reject(new Error("unused"));
  }

  getText(url: string): Promise<string> {
    this.requested.push(url);
    try {
      return Promise.resolve(this.respond(url));
    } catch (error) {
      return Promise.reject(error instanceof Error ? error : new Error(String(error)));
    }
  }
}

class FakeLlm implements LlmClient {
  readonly requests: LlmRequest[] = [];
  private readonly respond: (request: LlmRequest) => LlmResponse;

  constructor(respond: (request: LlmRequest) => LlmResponse) {
    this.respond = respond;
  }

  complete(request: LlmRequest): Promise<LlmResponse> {
    this.requests.push(request);
    try {
      return Promise.resolve(this.respond(request));
    } catch (error) {
      return Promise.reject(error instanceof Error ? error : new Error(String(error)));
    }
  }
}

function sourceCheckResponse(body: {
  is_source: boolean;
  kind: "listing" | "single_event" | "other";
  title: string | null;
  reason: string;
}): LlmResponse {
  return {
    text: JSON.stringify(body),
    stopReason: "end_turn",
    usage: { inputTokens: 300, outputTokens: 60 },
  };
}

const minimalScoutConfig: ScoutConfig = {
  keywords: { include: ["AI", "robotics"], exclude: [], topics: [] },
  eventTypes: ["conference", "hackathon", "scholarship", "summer_school"],
  dateWindowDays: 180,
  limits: {
    maxLlmCallsPerRun: 20,
    maxEscalationsPerRun: 2,
    maxFirecrawlPagesPerMonth: 100,
    maxFirecrawlPagesPerRun: 5,
  },
  sources: [{ kind: "devpost", cadence: "daily" }],
};

async function setup(options: { http?: FakeHttp; llm?: FakeLlm } = {}) {
  const store = new MemoryStore();
  const eleni = store.forUser("eleni");
  const nikos = store.forUser("nikos");
  const nikosProfile: ProfileInput = { ...sampleProfile, displayName: "Nikos" };
  await eleni.saveProfile(sampleProfile, profileHash(sampleProfile), now);
  await nikos.saveProfile(nikosProfile, profileHash(nikosProfile), now);
  const http =
    options.http ??
    new FakeHttp((url) => {
      if (url === AUEB_PAGE_URL) return AUEB_HTML;
      if (url === "https://aueb.example.test/feed.xml") return SAMPLE_RSS;
      if (url === "https://cal.example.test/events.ics") return SAMPLE_ICS;
      if (url === "https://example.test/events/robotics-summit") return eventHtml;
      throw new HttpError("not found", 404);
    });
  const llm =
    options.llm ??
    new FakeLlm((req) => {
      if (req.url.startsWith("lineup:source-check/")) {
        return sourceCheckResponse({
          is_source: true,
          kind: "listing",
          title: "AUEB CS Announcements",
          reason: "University department announcements listing.",
        });
      }
      return {
        text: JSON.stringify(recordedExtraction.output),
        stopReason: "end_turn",
        usage: { inputTokens: 900, outputTokens: 400 },
      };
    });
  const deps: WatchedSourceDeps = {
    store,
    safeHttp: http,
    llm,
    now: () => now,
    monthlyBudgetUsd: 10,
  };
  return { store, eleni, nikos, http, llm, deps };
}

describe("matchesOpportunitySignal", () => {
  it("matches English (singular + plural) and accent-folded Greek opportunity notices and skips admin noise", () => {
    expect(
      matchesOpportunitySignal("Πρόσκληση για Υποτροφίες Erasmus+ 2027", "https://a.gr/1"),
    ).toBe(true);
    expect(matchesOpportunitySignal("Ημερίδα Τεχνητής Νοημοσύνης", "https://a.gr/2")).toBe(true);
    expect(matchesOpportunitySignal("Summer School in Machine Learning", "https://a.gr/3")).toBe(
      true,
    );
    expect(matchesOpportunitySignal("2027 Software Internships", "https://a.gr/3b")).toBe(true);
    expect(matchesOpportunitySignal("EU Scholarships for CS Students", "https://a.gr/3c")).toBe(
      true,
    );
    expect(matchesOpportunitySignal("Spring Workshops", "https://a.gr/3d")).toBe(true);
    expect(matchesOpportunitySignal("Αλλαγή αίθουσας εξέτασης Μαθηματικών", "https://a.gr/4")).toBe(
      false,
    );
    expect(matchesOpportunitySignal("Exam room moved to Hall B", "https://a.gr/5")).toBe(false);
    expect(matchesOpportunitySignal("Secretariat office hours", "https://a.gr/6")).toBe(false);
  });
});

describe("detectStructuredFeed", () => {
  it("detects RSS and ICS feeds cleanly with titles", () => {
    expect(detectStructuredFeed("https://aueb.example.test/feed.xml", SAMPLE_RSS)).toEqual({
      kind: "rss",
      title: "AUEB Informatics Feed",
    });
    expect(detectStructuredFeed("https://cal.example.test/events.ics", SAMPLE_ICS)).toEqual({
      kind: "ics",
      title: "Athens Tech Calendar",
    });
    expect(detectStructuredFeed(AUEB_PAGE_URL, AUEB_HTML)).toBeNull();
  });
});

describe("addWatchedSource", () => {
  it("blocks private addresses and malformed links before any HTTP or LLM call", async () => {
    const { deps, eleni, http, llm } = await setup();
    expect(await addWatchedSource(deps, eleni, "http://127.0.0.1/admin")).toMatchObject({
      ok: false,
      error: "blocked_address",
    });
    expect(await addWatchedSource(deps, eleni, "http://169.254.169.254/latest")).toMatchObject({
      ok: false,
      error: "blocked_address",
    });
    expect(await addWatchedSource(deps, eleni, "not a url")).toMatchObject({
      ok: false,
      error: "bad_url",
    });
    expect(http.requested).toHaveLength(0);
    expect(llm.requests).toHaveLength(0);
  });

  it("auto-detects RSS and ICS feeds with zero LLM calls", async () => {
    const { deps, eleni, llm } = await setup();
    const rss = await addWatchedSource(deps, eleni, "https://aueb.example.test/feed.xml");
    const ics = await addWatchedSource(deps, eleni, "https://cal.example.test/events.ics");
    expect(rss).toMatchObject({
      ok: true,
      already: false,
      source: { kind: "rss", title: "AUEB Informatics Feed" },
    });
    expect(ics).toMatchObject({
      ok: true,
      already: false,
      source: { kind: "ics", title: "Athens Tech Calendar" },
    });
    expect(llm.requests).toHaveLength(0);
  });

  it("uses Haiku for HTML pages, rejects single events and non-sources, and deduplicates globally", async () => {
    const { deps, eleni, nikos, http, llm } = await setup();

    // User 1 adds AUEB announcements page -> 1 HTTP fetch + 1 Haiku check
    const added = await addWatchedSource(deps, eleni, AUEB_PAGE_URL);
    expect(added).toMatchObject({
      ok: true,
      already: false,
      source: { kind: "page", title: "AUEB CS Announcements" },
    });
    expect(http.requested).toHaveLength(1);
    expect(llm.requests).toHaveLength(1);

    // User 2 adds the same URL -> global dedupe: 0 extra HTTP fetches, 0 extra LLM calls!
    const second = await addWatchedSource(deps, nikos, AUEB_PAGE_URL);
    expect(second).toMatchObject({
      ok: true,
      already: false,
      source: { id: added.ok ? added.source.id : -1, title: "AUEB CS Announcements" },
    });
    expect(http.requested).toHaveLength(1);
    expect(llm.requests).toHaveLength(1);

    // Reject single_event cleanly
    const singleLlm = new FakeLlm(() =>
      sourceCheckResponse({
        is_source: false,
        kind: "single_event",
        title: "Robotics Summit",
        reason: "This is one event page.",
      }),
    );
    const s1 = await setup({ llm: singleLlm });
    expect(await addWatchedSource(s1.deps, s1.eleni, AUEB_PAGE_URL)).toMatchObject({
      ok: false,
      error: "single_event",
    });

    // Reject non-source cleanly
    const otherLlm = new FakeLlm(() =>
      sourceCheckResponse({
        is_source: false,
        kind: "other",
        title: null,
        reason: "Not an announcements or event listing.",
      }),
    );
    const s2 = await setup({ llm: otherLlm });
    expect(await addWatchedSource(s2.deps, s2.eleni, AUEB_PAGE_URL)).toMatchObject({
      ok: false,
      error: "not_source",
    });
  });

  it("enforces the 3-source limit and frees a slot after removal", async () => {
    const http = new FakeHttp(() => SAMPLE_RSS);
    const { deps, eleni } = await setup({ http });
    for (let i = 1; i <= MAX_WATCHED_SOURCES; i++) {
      const res = await addWatchedSource(deps, eleni, `https://feed-${String(i)}.example.test/rss`);
      expect(res.ok).toBe(true);
    }
    const over = await addWatchedSource(deps, eleni, "https://feed-4.example.test/rss");
    expect(over).toMatchObject({ ok: false, error: "limit_reached" });

    const list = await eleni.watchedSources();
    const first = list[0];
    expect(first).toBeDefined();
    if (first !== undefined) {
      expect(await eleni.removeUserSource(first.id)).toBe(true);
    }
    const afterRemove = await addWatchedSource(deps, eleni, "https://feed-4.example.test/rss");
    expect(afterRemove.ok).toBe(true);
  });

  it("enforces the daily Haiku source-check cap per user", async () => {
    const http = new FakeHttp(() => AUEB_HTML);
    const llm = new FakeLlm(() =>
      sourceCheckResponse({ is_source: false, kind: "other", title: null, reason: "No" }),
    );
    const { deps, eleni } = await setup({ http, llm });
    for (let i = 0; i < DAILY_SOURCE_ADDS; i++) {
      const res = await addWatchedSource(deps, eleni, `https://site-${String(i)}.example.test/p`);
      expect(res).toMatchObject({ ok: false, error: "not_source" });
    }
    const capped = await addWatchedSource(deps, eleni, "https://site-over.example.test/p");
    expect(capped).toMatchObject({ ok: false, error: "daily_cap" });
    expect(llm.requests).toHaveLength(DAILY_SOURCE_ADDS);
  });
});

describe("pollCustomSources", () => {
  it("skips admin links, extracts matching links once via linkHttp, links all watchers, and short-circuits unchanged pages", async () => {
    const { store, deps, eleni, nikos, http, llm } = await setup();
    await addWatchedSource(deps, eleni, AUEB_PAGE_URL);
    await addWatchedSource(deps, nikos, AUEB_PAGE_URL);
    // Unwatched user should NOT receive the custom source's events.
    const maria = store.forUser("maria");
    await maria.saveProfile(sampleProfile, profileHash(sampleProfile), now);

    const runId = await store.startRun(now);
    const errors: string[] = [];
    const totals: EnrichStats = { llmCalls: 0, costUsd: 0, extracted: 0, escalations: 0 };

    const enrichDeps = {
      config: minimalScoutConfig,
      store,
      http,
      linkHttp: http,
      safeHttp: http,
      llm,
      now: () => now,
      monthlyBudgetUsd: 10,
    };

    // First poll: fetches page, skips 2 admin notices for $0, extracts 1 matching robotics summit event!
    const created = await pollCustomSources(
      enrichDeps,
      runId,
      errors,
      totals,
      now,
      Date.now() + 60_000,
    );
    expect(created).toBe(1);
    expect(totals.llmCalls).toBe(1);
    expect(errors).toEqual([]);
    // Only the matching link was fetched — NEVER the two admin links!
    expect(http.requested).not.toContain("https://aueb.example.test/news/exam-room-change");
    expect(http.requested).not.toContain("https://aueb.example.test/news/office-hours");

    // Both Eleni and Nikos got the event via watched sources (NOT explicit linkEventIds / "Added by you").
    expect((await eleni.sourceEventIds()).size).toBe(1);
    expect((await nikos.sourceEventIds()).size).toBe(1);
    expect((await eleni.linkEventIds()).size).toBe(0);
    expect((await maria.sourceEventIds()).size).toBe(0);

    // Watched-source events respect the user's profile filters (e.g. if conference is unchecked, hidden).
    const eleniProfile = await eleni.getProfile();
    expect(eleniProfile).not.toBeNull();
    if (eleniProfile !== null) {
      const noConfProfile = { ...eleniProfile, opportunityTypes: ["hackathon" as const] };
      const feed = buildFeed(
        noConfProfile,
        await eleni.readyEvents(now),
        new Map(),
        [],
        now,
        { view: "all", min: 0, closingSoon: false, type: null, format: null },
        await eleni.linkEventIds(),
        false,
        await eleni.sourceEventIds(),
      );
      expect(feed.items).toHaveLength(0);
    }

    // A late-joining user watching the same globally deduplicated source immediately receives its ready event!
    const lateJoin = await addWatchedSource(deps, maria, AUEB_PAGE_URL);
    expect(lateJoin.ok).toBe(true);
    expect((await maria.sourceEventIds()).size).toBe(1);

    // Second poll with unchanged HTML: contentHash matches -> 0 LLM calls!
    const callsBefore = llm.requests.length;
    const created2 = await pollCustomSources(
      enrichDeps,
      runId,
      errors,
      totals,
      now,
      Date.now() + 60_000,
    );
    expect(created2).toBe(0);
    expect(llm.requests.length).toBe(callsBefore);
  });

  it("preserves fetchUrl (www + trailing slash) for relative links, settles non-HTML links, and stops on LLM outage", async () => {
    const trailingUrl = "https://www.dept.example.test/announcements/";
    const pageHtml = `<html><head><title>Dept</title></head><body>
      <a href="download-pdf?id=1">2027 Scholarships Brochure</a>
      <a href="robotics-summit">Robotics Conference 2027</a>
    </body></html>`;
    const http = new FakeHttp((url) => {
      if (url === trailingUrl) return pageHtml;
      if (url === "https://dept.example.test/announcements/download-pdf?id=1") {
        throw new UnsafeUrlError("not_html", "PDF");
      }
      if (url === "https://dept.example.test/announcements/robotics-summit") return eventHtml;
      throw new HttpError("not found", 404);
    });
    const { store, deps, eleni, llm } = await setup({ http });
    const added = await addWatchedSource(deps, eleni, trailingUrl);
    expect(added).toMatchObject({ ok: true, source: { url: trailingUrl } });

    const runId = await store.startRun(now);
    const errors: string[] = [];
    const totals: EnrichStats = { llmCalls: 0, costUsd: 0, extracted: 0, escalations: 0 };
    const enrichDeps = {
      config: minimalScoutConfig,
      store,
      http,
      linkHttp: http,
      safeHttp: http,
      llm,
      now: () => now,
      monthlyBudgetUsd: 10,
    };

    await pollCustomSources(enrichDeps, runId, errors, totals, now, Date.now() + 60_000);
    // Relative links resolved under /announcements/, PDF failed cleanly (never starving future scans), summit succeeded!
    expect(
      (await store.eventByUrl("https://dept.example.test/announcements/download-pdf?id=1"))?.status,
    ).toBe("extraction_failed");
    expect(
      (await store.eventByUrl("https://dept.example.test/announcements/robotics-summit"))?.status,
    ).toBe("ready");
    const updated = await store.customSourceByUrl("https://dept.example.test/announcements");
    expect(updated?.contentHash).not.toBeNull();
    expect(updated?.seenUrls).toContain(
      "https://dept.example.test/announcements/download-pdf?id=1",
    );

    // If an earlier pass already recorded an LLM outage, pollCustomSources doesn't invoke the LLM again.
    const llmCallsBefore = llm.requests.length;
    const stoppedErrors = ["LLM work stopped for this run"];
    await store.upsertCustomSource({
      canonicalUrl: "https://other.example.test/ann",
      fetchUrl: "https://other.example.test/ann",
      kind: "rss",
      title: "Other",
      contentHash: null,
      seenUrls: [],
      lastCheckedAt: now,
    });
    const other = await store.customSourceByUrl("https://other.example.test/ann");
    if (other !== null) await store.addUserSource(eleni.userId, other.id, now);
    const rssHttp = new FakeHttp((url) =>
      url === "https://other.example.test/ann" ? SAMPLE_RSS : eventHtml,
    );
    await pollCustomSources(
      { ...enrichDeps, safeHttp: rssHttp, linkHttp: rssHttp },
      runId,
      stoppedErrors,
      totals,
      now,
      Date.now() + 60_000,
    );
    expect(llm.requests.length).toBe(llmCallsBefore);
  });

  it("auto-pauses a custom source after 3 consecutive failures", async () => {
    let broken = false;
    const http = new FakeHttp((url) => {
      if (broken) throw new HttpError("server error", 503);
      if (url === "https://aueb.example.test/feed.xml") return SAMPLE_RSS;
      throw new HttpError("not found", 404);
    });
    const { store, deps, eleni, llm } = await setup({ http });
    await addWatchedSource(deps, eleni, "https://aueb.example.test/feed.xml");
    broken = true;

    const runId = await store.startRun(now);
    const enrichDeps = {
      config: minimalScoutConfig,
      store,
      http,
      linkHttp: http,
      safeHttp: http,
      llm,
      now: () => now,
      monthlyBudgetUsd: 10,
    };

    for (let i = 0; i < MAX_CUSTOM_SOURCE_FAILURES; i++) {
      const errors: string[] = [];
      const totals: EnrichStats = { llmCalls: 0, costUsd: 0, extracted: 0, escalations: 0 };
      await pollCustomSources(enrichDeps, runId, errors, totals, now, Date.now() + 60_000);
    }

    expect(await store.activeCustomSources()).toHaveLength(0);
    const watched = await eleni.watchedSources();
    expect(watched[0]?.pausedAt).not.toBeNull();
  });
});
