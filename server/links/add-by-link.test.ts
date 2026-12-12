import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { profileHash } from "../scoring/match.js";
import { HttpError, type Http } from "../pipeline/http.js";
import { LlmError, type LlmClient, type LlmRequest, type LlmResponse } from "../pipeline/llm.js";
import { MemoryStore } from "../store/memory.js";
import { OPPORTUNITY_TYPES, type ProfileInput } from "../../src/shared/profile.js";
import { addByLink, DAILY_LINK_EXTRACTIONS, parseLink, type AddLinkDeps } from "./add-by-link.js";

const URL_A = "https://example.test/events/robotics-summit";
const html = readFileSync("fixtures/replay-app/pages/robotics-summit.html", "utf8");
const recorded = JSON.parse(
  readFileSync("fixtures/replay-app/llm/extract-robotics-summit.json", "utf8"),
) as { output: Record<string, unknown> };

const now = new Date("2026-12-05T10:00:00.000Z");
const input: ProfileInput = {
  displayName: "Alex",
  age: null,
  cityId: "athens",
  stage: null,
  opportunityTypes: [...OPPORTUNITY_TYPES],
  formats: ["local", "online"],
  interests: ["ai", "robotics"],
  goals: "Win a robotics competition this year",
  socialUrl: null,
  showGoing: false,
  digestFrequency: "weekly",
};

class FakeHttp implements Http {
  readonly requested: string[] = [];
  private readonly answer: (url: string) => string;
  constructor(answer: (url: string) => string) {
    this.answer = answer;
  }
  getJson(): Promise<unknown> {
    return Promise.reject(new Error("unused"));
  }
  getText(url: string): Promise<string> {
    this.requested.push(url);
    try {
      return Promise.resolve(this.answer(url));
    } catch (error) {
      return Promise.reject(error instanceof Error ? error : new Error(String(error)));
    }
  }
}

class FakeLlm implements LlmClient {
  readonly requests: LlmRequest[] = [];
  private readonly answer: (request: LlmRequest) => LlmResponse;
  constructor(answer: (request: LlmRequest) => LlmResponse) {
    this.answer = answer;
  }
  complete(request: LlmRequest): Promise<LlmResponse> {
    this.requests.push(request);
    try {
      return Promise.resolve(this.answer(request));
    } catch (error) {
      return Promise.reject(error instanceof Error ? error : new Error(String(error)));
    }
  }
}

function extraction(overrides: Record<string, unknown> = {}): LlmResponse {
  return {
    text: JSON.stringify({ ...recorded.output, ...overrides }),
    stopReason: "end_turn",
    usage: { inputTokens: 1000, outputTokens: 500 },
  };
}

/** Extraction answers as given; scoring calls fail, so scores fall back to the heuristic. */
async function setup(
  options: {
    http?: FakeHttp;
    llm?: FakeLlm;
    budget?: number;
  } = {},
) {
  const store = new MemoryStore();
  const mine = store.forUser("alex");
  await mine.saveProfile(input, profileHash(input), now);
  const http = options.http ?? new FakeHttp(() => html);
  const llm =
    options.llm ??
    new FakeLlm((request) => {
      if (request.url.startsWith("lineup:score/")) throw new LlmError("down", "systemic");
      return extraction();
    });
  const deps: AddLinkDeps = {
    store,
    linkHttp: http,
    llm,
    now: () => now,
    monthlyBudgetUsd: options.budget ?? 10,
  };
  return { store, mine, http, llm, deps };
}

describe("parseLink", () => {
  it("accepts a bare host and refuses junk", () => {
    expect(parseLink("lu.ma/abc")?.toString()).toBe("https://lu.ma/abc");
    expect(parseLink("  https://x.test/e ")?.toString()).toBe("https://x.test/e");
    expect(parseLink("two words")).toBeNull();
    expect(parseLink("")).toBeNull();
  });
});

describe("addByLink", () => {
  it("avoids paid work on full and cancelled public listings", async () => {
    const { store, mine, deps } = await setup();
    await addByLink(deps, mine, URL_A);
    await store.promoteToScout(URL_A, now);
    const row = await store.eventByUrl(URL_A);
    if (!row) throw new Error("Missing listing");
    const source = "luma",
      sourceId = "evt-promoted@events.lu.ma";
    const before = store.llmCalls.length;
    await store.refreshRegistrations([
      { source, sourceId, registration: "sold-out", canonicalUrl: URL_A },
    ]);
    expect(await addByLink(deps, mine, URL_A)).toMatchObject({ error: "sold-out" });
    await store.requeueForExtraction([row.id], now);
    await store.refreshRegistrations([
      { source, sourceId, registration: "cancelled", canonicalUrl: URL_A },
    ]);
    expect(await addByLink(deps, mine, URL_A)).toMatchObject({ error: "cancelled" });
    expect(store.llmCalls).toHaveLength(before);
  });

  it("adds a ready event, falling back to a Quick match when scoring is down", async () => {
    const { store, mine, deps } = await setup();
    const stages: string[] = [];
    const result = await addByLink(deps, mine, URL_A, (stage) => stages.push(stage));
    expect(result).toEqual({ ok: true, eventId: 1, already: false });
    expect(stages).toEqual(["fetching", "reading", "scoring"]);
    expect(await store.getEvent(1)).toMatchObject({
      origin: "link",
      addedBy: "alex",
      status: "ready",
      source: "link",
      title: "Robotics Summit Athens 2027",
      type: "conference",
    });
    expect(await store.scoresFor("alex")).toEqual([
      expect.objectContaining({ eventId: 1, model: "heuristic", reason: null }),
    ]);
  });

  it("stores a non-tech page or non-event tech page as rejected and answers from the cache next time", async () => {
    const llm = new FakeLlm(() =>
      extraction({
        is_tech_event: {
          value: false,
          evidence: "Hosted by the Hellenic Robotics Society",
          confidence: "high",
        },
      }),
    );
    const { mine, deps, http } = await setup({ llm });
    expect(await addByLink(deps, mine, URL_A)).toMatchObject({ ok: false, error: "not_tech" });
    expect(await addByLink(deps, mine, URL_A)).toMatchObject({ ok: false, error: "not_tech" });
    expect(llm.requests).toHaveLength(1);
    expect(http.requested).toHaveLength(1);

    // An unconfirmed non-event page (e.g. a tech company homepage with is_tech_event null) is rejected too.
    const homepageLlm = new FakeLlm(() =>
      extraction({
        is_tech_event: { value: null, evidence: null, confidence: "low" },
        start: { value: null, evidence: null, confidence: "high" },
      }),
    );
    const home = await setup({ llm: homepageLlm });
    expect(await addByLink(home.deps, home.mine, "https://example.test/company")).toMatchObject({
      ok: false,
      error: "not_tech",
    });
  });

  it("refuses an ended event", async () => {
    const evidence = "Saturday, March 13, 2026, 10:00 to 18:00 (Athens time)";
    const llm = new FakeLlm(() =>
      extraction({
        start: { value: "2026-03-13T10:00", evidence, confidence: "high" },
        end: { value: "2026-03-13T18:00", evidence, confidence: "high" },
      }),
    );
    const http = new FakeHttp(() => html.replaceAll("2027", "2026"));
    const { store, mine, deps } = await setup({ llm, http });
    expect(await addByLink(deps, mine, URL_A)).toMatchObject({ ok: false, error: "ended" });
    expect((await store.eventByUrl(URL_A))?.status).toBe("closed");
  });

  it("says 404 pages don't exist and other fetch failures can be retried", async () => {
    const gone = new FakeHttp(() => {
      throw new HttpError("gone", 404);
    });
    const a = await setup({ http: gone });
    expect(await addByLink(a.deps, a.mine, URL_A)).toMatchObject({ error: "not_found" });
    const down = new FakeHttp(() => {
      throw new Error("ECONNRESET");
    });
    const b = await setup({ http: down });
    expect(await addByLink(b.deps, b.mine, URL_A)).toMatchObject({ error: "fetch_failed" });
    expect(await b.store.eventByUrl(URL_A)).toBeNull();
  });

  it("gives a Try again error when the LLM is down, storing nothing", async () => {
    const llm = new FakeLlm(() => {
      throw new LlmError("overloaded", "systemic");
    });
    const { store, mine, deps } = await setup({ llm });
    expect(await addByLink(deps, mine, URL_A)).toMatchObject({ error: "llm_failed" });
    expect(await store.eventByUrl(URL_A)).toBeNull();
    expect(store.llmCalls).toEqual([
      expect.objectContaining({ purpose: "extract", userId: "alex", outcome: "error" }),
    ]);
  });

  it("stops at the monthly budget and the daily link cap", async () => {
    const poor = await setup({ budget: 0 });
    expect(await addByLink(poor.deps, poor.mine, URL_A)).toMatchObject({
      error: "budget",
      message: "Lineup is at its AI budget today; try later.",
    });
    expect(poor.llm.requests).toHaveLength(0);
    expect(poor.http.requested).toEqual([]);

    const busy = await setup();
    for (let index = 0; index < DAILY_LINK_EXTRACTIONS; index++) {
      await busy.store.recordLlmCall({
        runId: null,
        userId: "alex",
        purpose: "extract",
        url: `https://example.test/${String(index)}`,
        model: "claude-haiku-5-5",
        outcome: "ok",
        inputTokens: 1,
        outputTokens: 1,
        costUsd: 0,
        at: now,
      });
    }
    expect(await addByLink(busy.deps, busy.mine, URL_A)).toMatchObject({ error: "daily_cap" });
    expect(busy.http.requested).toEqual([]);
  });

  it("fetches the address as pasted and caches under the canonical URL", async () => {
    const { store, mine, deps, http } = await setup();
    await addByLink(deps, mine, "http://www.example.test/events/robotics-summit/?utm_source=x");
    expect(http.requested).toEqual([
      "http://www.example.test/events/robotics-summit/?utm_source=x",
    ]);
    expect((await store.eventByUrl(URL_A))?.id).toBe(1);
    expect(await store.getExtraction(URL_A)).not.toBeNull();
  });

  it("refuses an oversized page from the Firecrawl path", async () => {
    const { mine, deps } = await setup({ http: new FakeHttp(() => "x".repeat(5_000_001)) });
    expect(await addByLink(deps, mine, URL_A)).toMatchObject({ error: "too_large" });
  });

  it("runs one add per user at a time, so parallel pastes respect the daily cap", async () => {
    const { store, mine, deps, llm } = await setup();
    for (let index = 0; index < DAILY_LINK_EXTRACTIONS - 1; index++) {
      await store.recordLlmCall({
        runId: null,
        userId: "alex",
        purpose: "extract",
        url: `https://example.test/${String(index)}`,
        model: "claude-haiku-5-5",
        outcome: "ok",
        inputTokens: 1,
        outputTokens: 1,
        costUsd: 0,
        at: now,
      });
    }
    const results = await Promise.all([
      addByLink(deps, mine, "https://example.test/a"),
      addByLink(deps, mine, "https://example.test/b"),
      addByLink(deps, mine, "https://example.test/c"),
    ]);
    const extractions = llm.requests.filter((request) => !request.url.startsWith("lineup:"));
    expect(extractions).toHaveLength(1);
    expect(results.filter((result) => !result.ok && result.error === "daily_cap")).toHaveLength(2);
  });

  it("finishes an add that was cut off before extraction landed, as a new add", async () => {
    const { store, mine, deps } = await setup();
    const id = await store.insertIfNew(
      {
        source: "link",
        sourceId: URL_A,
        canonicalUrl: URL_A,
        dedupeHash: null,
        title: "Robotics Summit Athens 2027",
        organiser: null,
        type: "conference",
        startsAt: null,
        endsAt: null,
        timezone: "UTC",
        locationText: "",
        isOnline: false,
        scoutedCityId: null,
        accessType: null,
        registerUrl: null,
        prizes: null,
        tags: [],
        unverifiedFields: [],
      },
      now,
      { origin: "link", addedBy: "alex" },
    );
    if (id === null) throw new Error("insert failed");
    await store.addUserLink("alex", id);
    expect(await addByLink(deps, mine, URL_A)).toEqual({ ok: true, eventId: id, already: false });
    expect((await store.getEvent(id))?.status).toBe("ready");
  });

  it("answers a link to a merged duplicate with the listing that was kept", async () => {
    const { store, mine, deps } = await setup();
    await addByLink(deps, mine, URL_A);
    await store.promoteToScout(URL_A, now);
    const stored = await store.getEvent(1);
    if (stored === null) throw new Error("missing");
    const { id: _id, status: _status, origin: _origin, addedBy: _addedBy, ...first } = stored;
    const other = "https://other.test/robotics-summit";
    const kept = await store.insertIfNew(
      { ...first, source: "devpost", sourceId: other, canonicalUrl: other },
      now,
    );
    if (kept === null) throw new Error("insert failed");
    await store.applyExtraction(kept, first, "ready", now);
    expect(await store.mergeDuplicate(1, kept, now)).toBe(true);
    // The kept copy is a scouted event Alex's filters show: it's already in their lineup.
    expect(await addByLink(deps, mine, URL_A)).toEqual({ ok: true, eventId: kept, already: true });
  });

  it("brings back an event the user had dismissed", async () => {
    const { mine, deps } = await setup();
    await addByLink(deps, mine, URL_A);
    await mine.setStatus(1, "dismissed", now);
    expect(await addByLink(deps, mine, URL_A)).toEqual({ ok: true, eventId: 1, already: false });
    expect(await mine.statuses()).toEqual(new Map());
  });

  it("answers within its time budget", async () => {
    const slow = new FakeHttp(() => html);
    slow.getText = () => new Promise(() => undefined);
    const { mine, deps } = await setup({ http: slow });
    expect(await addByLink(deps, mine, URL_A, undefined, 20)).toMatchObject({ error: "timeout" });
  });
});
