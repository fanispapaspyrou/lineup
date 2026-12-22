import { describe, expect, it } from "vitest";
import { PageHttp } from "./sources/page-http.js";
import type { ScoutConfig } from "./config.js";
import {
  EXTRACTION_TIME_BUDGET_MS,
  enrichPending,
  UNREACHABLE_DROP_AFTER_MS,
  UNREACHABLE_LISTING_AFTER_MS,
} from "./enrich.js";
import { HttpError, type Http } from "./http.js";
import { LlmError, type LlmClient } from "./llm.js";
import { canonicalUrl, normalizeItem, publicUrl } from "./normalize.js";
import {
  closeDelisted,
  closeGoneEvents,
  GONE_CHECK_RUNS,
  createReplayDeps,
  monthlyBudgetFromEnv,
  pickForReextraction,
  REEXTRACT_TIME_BUDGET_MS,
  runLimits,
  runPipeline,
  type PipelineDeps,
} from "./scout.js";

describe("runPipeline (replay)", () => {
  it("scouts, filters, extracts once per URL and marks events ready", async () => {
    const deps = await createReplayDeps("fixtures/replay-basic");
    const summary = await runPipeline(deps);
    expect(summary).toMatchObject({
      mode: "replay",
      sources: 2,
      itemsFetched: 7,
      itemsFiltered: 4,
      itemsNew: 3,
      extracted: 3,
      llmCalls: 4,
      errors: [],
      failed: false,
    });

    const ready = await deps.store.eventsByStatus("ready", 10);
    expect(ready.map((event) => event.title)).toEqual([
      "Open AI Builders Hackathon",
      "Athens Robotics Challenge 2027",
      "Berlin AI Meetup Hack",
    ]);
    expect(ready[1]).toMatchObject({
      timezone: "Europe/Athens",
      startsAt: "2027-02-20T07:00:00.000Z",
      accessType: "application",
      applyDeadline: "2027-01-31T21:59:00.000Z",
      summary: expect.stringContaining("robotics competition in Athens") as unknown,
      tags: expect.arrayContaining(["robotics", "hardware"]) as unknown,
    });
    // Weak critical fields on one page: one Sonnet escalation, logged with its purpose.
    expect(deps.store.llmCalls.map((call) => call.purpose)).toEqual([
      "extract",
      "extract",
      "escalate",
      "extract",
    ]);
  });

  it("refreshes a rescheduled calendar UID without paying again or replacing other fields", async () => {
    const deps = await createReplayDeps("fixtures/replay-basic");
    const url = "https://example.test/athens.ics";
    const config: ScoutConfig = {
      ...deps.config,
      eventTypes: ["meetup"],
      sources: [
        { kind: "ics", url, name: "Athens AI", type: "meetup", city: "athens", cadence: "daily" },
      ],
    };
    const poll = (day: string) =>
      runPipeline({
        ...deps,
        config,
        monthlyBudgetUsd: 0,
        sourceHttp: new PageHttp({
          [url]: [
            "BEGIN:VCALENDAR",
            "BEGIN:VEVENT",
            "UID:123",
            "URL:https://example.test/ai",
            "SUMMARY:AI meetup",
            "DTSTART;TZID=Europe/Athens:202702" + day + "T180000",
            "DTEND;TZID=Europe/Athens:202702" + day + "T210000",
            "END:VEVENT",
            "END:VCALENDAR",
          ].join("\n"),
        }),
      });
    await poll("12");
    const first = (await deps.store.eventsByStatus("pending_extraction", 1))[0];
    if (!first) throw new Error("Missing calendar listing");
    await deps.store.applyExtraction(
      first.id,
      { ...first, summary: "AI demos", unverifiedFields: ["cost"] },
      "ready",
      deps.now(),
      { closesAt: "2026-01-01T00:00:00.000Z" },
    );
    const next = await poll("15");
    expect(next).toMatchObject({ itemsNew: 0, llmCalls: 0 });
    expect(await deps.store.getEvent(first.id)).toMatchObject({
      startsAt: "2027-02-15T16:00:00.000Z",
      endsAt: "2027-02-15T19:00:00.000Z",
      status: "ready",
      summary: "AI demos",
      dedupeHash: null,
      unverifiedFields: ["cost"],
    });
  });

  it("is idempotent: a second run inserts and pays for nothing", async () => {
    const deps = await createReplayDeps("fixtures/replay-basic");
    await runPipeline(deps);
    const second = await runPipeline(deps);
    expect(second).toMatchObject({ itemsNew: 0, llmCalls: 0, extracted: 0 });
  });

  it("re-extracts ready events, and puts back any the run couldn't reach", async () => {
    const deps = await createReplayDeps("fixtures/replay-basic");
    await runPipeline(deps);
    const ready = (await deps.store.eventsByStatus("ready", 10)).map((event) => event.id);
    expect(ready.length).toBeGreaterThan(0);
    // Re-extraction asks the model again (a prompt-only change must take effect), cache or not.
    const calls = deps.store.llmCalls.length;
    const again = await runPipeline(deps, { reextract: 10 });
    expect(again.extracted).toBe(ready.length);
    expect(deps.store.llmCalls.length - calls).toBeGreaterThanOrEqual(ready.length);
    expect(again.llmCalls).toBeGreaterThanOrEqual(ready.length);
    // Whatever the run manages (here: no budget), every requeued event ends up ready again.
    const broke = await runPipeline({ ...deps, monthlyBudgetUsd: 0 }, { reextract: 10 });
    expect(broke.errors).toContain(`re-extracting ${String(ready.length)} ready events`);
    expect((await deps.store.eventsByStatus("ready", 10)).map((event) => event.id).sort()).toEqual(
      [...ready].sort(),
    );
  });

  it("revalidates ready events from their stored answers, with no LLM calls", async () => {
    const deps = await createReplayDeps("fixtures/replay-basic");
    await runPipeline(deps);
    const ready = await deps.store.eventsByStatus("ready", 10);
    const first = ready[0];
    if (first === undefined) throw new Error("no ready event");
    // An event whose dates an older validator threw away.
    await deps.store.requeueForExtraction([first.id], deps.now());
    await deps.store.applyExtraction(
      first.id,
      { ...first, startsAt: null, endsAt: null, unverifiedFields: ["dates"] },
      "ready",
      deps.now(),
    );
    const calls = deps.store.llmCalls.length;
    const run = await runPipeline(deps, { revalidate: true });
    expect(run.llmCalls).toBe(0);
    expect(deps.store.llmCalls.length).toBe(calls);
    expect(run.errors).toContain(
      `revalidated ${String(ready.length)} of ${String(ready.length)} ready events (0 no longer ready)`,
    );
    const after = await deps.store.getEvent(first.id);
    expect(after).toMatchObject({
      status: "ready",
      startsAt: first.startsAt,
      endsAt: first.endsAt,
    });
    // Not a new extraction: --reextract's oldest-first order is unchanged.
    expect(after?.ratedAt).toBe(first.ratedAt);
  });

  it("revalidation leaves an event whose page won't load exactly as it was", async () => {
    const deps = await createReplayDeps("fixtures/replay-basic");
    await runPipeline(deps);
    const ready = await deps.store.eventsByStatus("ready", 10);
    // Every page is gone today (404): a normal pass would fail such events for good.
    const gone = {
      getJson: deps.http.getJson.bind(deps.http),
      getText: (url: string) => Promise.reject(new HttpError(`GET ${url} failed: HTTP 404`, 404)),
    };
    const run = await runPipeline({ ...deps, http: gone }, { revalidate: true });
    expect(run.errors).toContain(
      `revalidated 0 of ${String(ready.length)} ready events (0 no longer ready)`,
    );
    expect(await deps.store.eventsByStatus("ready", 10)).toEqual(ready);
  });

  /** The basic replay, with event pages answering as `page` says. */
  async function withPages(page: (url: string) => Promise<string> | null) {
    const deps = await createReplayDeps("fixtures/replay-basic");
    const requested: string[] = [];
    const http: Http = {
      getJson: deps.http.getJson.bind(deps.http),
      getText: (url) => {
        requested.push(url);
        return page(url) ?? deps.http.getText(url);
      },
    };
    return { deps, http, requested };
  }

  it("closes an event whose page turns out to be removed when it is read again", async () => {
    const { deps, http } = await withPages(() =>
      Promise.reject(new HttpError("GET page failed: HTTP 403; the site answered HTTP 410", 410)),
    );
    await runPipeline(deps);
    const ready = await deps.store.eventsByStatus("ready", 10);
    const run = await runPipeline({ ...deps, http }, { reextract: 1 });
    expect(run.errors.some((error) => error.startsWith("closed 1 removed events"))).toBe(true);
    expect(await deps.store.eventsByStatus("closed", 10)).toHaveLength(1);
    expect(await deps.store.eventsByStatus("ready", 10)).toHaveLength(ready.length - 1);
  });

  it("names an event listed only by its URL after its own page", async () => {
    const seen = await withPages(() => null);
    await runPipeline(seen.deps);
    const known = (await seen.deps.store.eventsByStatus("ready", 10))[0];
    if (known === undefined) throw new Error("nothing ready");
    const { deps, http } = await withPages((url) =>
      seen.deps.http
        .getText(url)
        .then((html) => `<meta property="og:title" content="DevFest 2027 · Athens | GDG">${html}`),
    );
    const id = await deps.store.insertIfNew(
      { ...known, title: "devfest 2027", source: "page", dedupeHash: null },
      deps.now(),
    );
    if (id === null) throw new Error("not inserted");
    await enrichPending({ ...deps, http }, 0, [], { llmCalls: 0, costUsd: 0, extracted: 0 });
    const event = await deps.store.getEvent(id);
    expect(event?.status).toBe("ready");
    expect(event?.title).toBe("DevFest 2027 · Athens");
  });

  it("never lets a listing replace facts read from the page on re-extraction", async () => {
    const { deps, http } = await withPages(() =>
      Promise.reject(new HttpError("GET page failed: HTTP 403", 403)),
    );
    await runPipeline(deps);
    const ready = await deps.store.eventsByStatus("ready", 10);
    const calls = deps.store.llmCalls.length;
    const run = await runPipeline({ ...deps, http }, { reextract: 5 });
    expect(await deps.store.eventsByStatus("ready", 10)).toEqual(ready);
    expect(deps.store.llmCalls).toHaveLength(calls);
    expect(run.errors.filter((error) => error.includes("left unchanged"))).toHaveLength(3);
  });

  it("with listingOnly, re-reads only events whose latest answer came from a listing", async () => {
    const { deps } = await withPages(() => null);
    await runPipeline(deps);
    const [first, second] = await deps.store.eventsByStatus("ready", 10);
    if (first === undefined || second === undefined) throw new Error("no ready events");
    const pick = () => pickForReextraction(deps.store, deps.now(), 10, { listingOnly: true });
    expect(await pick()).toEqual([]);
    const answer = await deps.store.getExtraction(first.canonicalUrl);
    if (answer === null) throw new Error("no answer");
    const later = new Date(deps.now().getTime() + 60_000);
    await deps.store.saveExtraction({ ...answer, url: `${first.canonicalUrl}#listing` }, later);
    expect(await pick()).toEqual([first.id]);
    // Read from its page again since: nothing left to repair.
    await deps.store.saveExtraction(answer, new Date(later.getTime() + 60_000));
    expect(await pick()).toEqual([]);
  });

  it("tries www when the bare host is unreachable, and links to the spelling that works", async () => {
    const { deps, http, requested } = await withPages((url) =>
      url.startsWith("https://www.") ? null : Promise.reject(new TypeError("fetch failed")),
    );
    // Recorded pages are keyed by their bare URL: serve them on www only.
    const wwwOnly: Http = {
      ...http,
      getText: (url) =>
        url.startsWith("https://www.") ? deps.http.getText(canonicalUrl(url)) : http.getText(url),
    };
    const run = await runPipeline({ ...deps, http: wwwOnly });
    expect(requested.every((url) => !url.startsWith("https://www."))).toBe(true);
    const ready = await deps.store.eventsByStatus("ready", 10);
    expect(ready).toHaveLength(3);
    expect(run.errors).toEqual([]);
    for (const event of ready) expect(publicUrl(event)).toMatch(/^https:\/\/www\./);
  });

  it("gives up on a page that stays unreachable, and reads the listing instead when there is one", async () => {
    const { deps, http } = await withPages(() => Promise.reject(new TypeError("fetch failed")));
    const run = { ...deps, http };
    await runPipeline(run);
    const pending = await deps.store.eventsByStatus("pending_extraction", 10);
    expect(pending).toHaveLength(3);
    const after = (ms: number) => () => new Date(deps.now().getTime() + ms);
    const asked: string[] = [];
    const llm: LlmClient = {
      complete: (request) => {
        asked.push(request.url);
        return Promise.reject(new LlmError("stop here", "systemic"));
      },
    };
    const statuses = async () =>
      (await Promise.all(pending.map(({ id }) => deps.store.getEvent(id)))).map((e) => e?.status);

    // Many failures in a short time are one outage.
    for (let attempt = 0; attempt < 12; attempt++) await runPipeline({ ...run, llm });
    expect(await statuses()).toEqual(pending.map(() => "pending_extraction"));
    expect(asked).toEqual([]);

    // Devpost's listing text stands in for its page; an event with none is dropped later.
    await runPipeline({ ...run, llm, now: after(UNREACHABLE_LISTING_AFTER_MS) });
    expect(asked).toEqual([expect.stringMatching(/#listing$/)]);
    const bare = await deps.store.insertIfNew(
      normalizeItem({
        source: "page",
        sourceId: "bare",
        url: "https://bare.example.test/event",
        title: "AI workshop with no listing text",
        organiser: null,
        type: "workshop",
        startDate: null,
        endDate: null,
        locationText: "",
        isOnline: false,
        accessType: null,
        registerUrl: null,
        prizes: null,
        tags: [],
        unverifiedFields: ["dates"],
      }),
      deps.now(),
    );
    if (bare === null) throw new Error("not inserted");
    const enrich = (now: () => Date) =>
      enrichPending(
        { ...run, llm, now },
        0,
        [],
        { llmCalls: 0, costUsd: 0, extracted: 0 },
        {
          onlyIds: [bare],
        },
      );
    await enrich(deps.now);
    await enrich(after(UNREACHABLE_LISTING_AFTER_MS));
    expect((await deps.store.getEvent(bare))?.status).toBe("pending_extraction");
    await enrich(after(UNREACHABLE_DROP_AFTER_MS));
    expect((await deps.store.getEvent(bare))?.status).toBe("extraction_failed");
  });

  it("starts the unreachable clock again once a page has answered", async () => {
    const { deps, http } = await withPages(() => Promise.reject(new TypeError("fetch failed")));
    await runPipeline({ ...deps, http });
    // The page answers, but the budget is spent: still waiting, no longer failing.
    await runPipeline({ ...deps, monthlyBudgetUsd: 0 });
    const [first] = await deps.store.eventsByStatus("pending_extraction", 10);
    if (first === undefined) throw new Error("nothing pending");
    const late = () => new Date(deps.now().getTime() + UNREACHABLE_DROP_AFTER_MS);
    await enrichPending(
      { ...deps, http, now: late },
      0,
      [],
      { llmCalls: 0, costUsd: 0, extracted: 0 },
      {
        onlyIds: [first.id],
      },
    );
    expect((await deps.store.getEvent(first.id))?.status).toBe("pending_extraction");
  });

  it("closes events a complete listing dropped twice in a row, and never on a broken listing", async () => {
    const { deps } = await withPages(() => null);
    await runPipeline(deps);
    const { store } = deps;
    const own = (await store.eventsByStatus("ready", 10)).filter((e) => e.source === "devpost");
    const [removed] = own;
    if (removed === undefined) throw new Error("no ready devpost event");
    const all = new Set(own.map((event) => event.sourceId));
    const without = new Set([...all].filter((id) => id !== removed.sourceId));
    const status = async () => (await store.getEvent(removed.id))?.status;

    expect(await closeDelisted(store, "devpost", without, deps.now())).toEqual([]);
    // Listed again in between: one bad listing, not a removed event.
    await closeDelisted(store, "devpost", all, deps.now());
    await closeDelisted(store, "devpost", without, deps.now());
    expect(await status()).toBe("ready");
    const notes = await closeDelisted(store, "devpost", without, deps.now());
    expect(notes).toEqual([`closed 1 events devpost no longer lists: ${String(removed.id)}`]);
    expect(await status()).toBe("closed");

    // A listing that suddenly lacks most events says nothing about any of them.
    const many = Array.from({ length: 12 }, (_, index) => ({
      ...removed,
      id: 1000 + index,
      sourceId: `x${String(index)}`,
    }));
    store.readyEvents = () => Promise.resolve(many);
    for (let run = 0; run < 2; run++) {
      expect((await closeDelisted(store, "devpost", new Set(), deps.now()))[0]).toMatch(
        /none closed/,
      );
    }
  });

  it("closes events whose page is gone, but not ones that time out or refuse us", async () => {
    const { deps } = await withPages(() => null);
    await runPipeline(deps);
    const ready = await deps.store.eventsByStatus("ready", 10);
    const answering = (error: () => Error): Http => ({
      getJson: () => Promise.reject(error()),
      getText: () => Promise.reject(error()),
    });
    const wholeCycle = async (http: Http) => {
      const closed = [];
      for (let run = 0; run < GONE_CHECK_RUNS; run++) {
        const at = new Date(deps.now().getTime() + run * 12 * 3_600_000);
        closed.push(...(await closeGoneEvents(deps.store, http, at)));
      }
      return closed;
    };
    expect(await wholeCycle(answering(() => new TypeError("fetch failed")))).toEqual([]);
    expect(await wholeCycle(answering(() => new HttpError("blocked", 403)))).toEqual([]);
    expect(await wholeCycle(answering(() => new HttpError("down", 503)))).toEqual([]);
    expect(await wholeCycle(answering(() => new HttpError("gone", 410)))).toHaveLength(
      ready.length,
    );
    expect(await deps.store.eventsByStatus("ready", 10)).toEqual([]);
  });

  it("re-extraction shares the run's call cap with the normal pass", async () => {
    const deps = await createReplayDeps("fixtures/replay-basic");
    await runPipeline(deps);
    const ready = await deps.store.eventsByStatus("ready", 10);
    const capped = { ...deps.config, limits: { ...deps.config.limits, maxLlmCallsPerRun: 1 } };
    // A re-extract run gets N extra calls (here 1 + 1), shared by both passes, never a fresh set.
    const run = await runPipeline({ ...deps, config: capped }, { reextract: 1 });
    expect(run.llmCalls).toBeLessThanOrEqual(2);
    expect(await deps.store.eventsByStatus("ready", 10)).toHaveLength(ready.length);
  });

  it("stops extraction at the time budget, leaving events pending for the next run", async () => {
    const deps = await createReplayDeps("fixtures/replay-basic");
    await runPipeline({ ...deps, monthlyBudgetUsd: 0 });
    const runId = await deps.store.startRun(deps.now());
    const errors: string[] = [];
    const stats = { llmCalls: 0, costUsd: 0, extracted: 0 };
    await enrichPending(deps, runId, errors, stats, { deadlineAt: Date.now() - 1 });
    expect(errors).toContain(
      "extraction time budget reached: remaining events wait for the next run",
    );
    expect(stats.llmCalls).toBe(0);
    expect(await deps.store.eventsByStatus("pending_extraction", 10)).toHaveLength(3);
  });

  it("logs a timed-out call at its worst case and stops LLM work without charging the event", async () => {
    const deps = await createReplayDeps("fixtures/replay-basic");
    const slow = {
      complete: () =>
        Promise.reject(new LlmError("anthropic: call timed out", "systemic", { timedOut: true })),
    };
    const run = await runPipeline({ ...deps, llm: slow });
    expect(run.extracted).toBe(0);
    expect(run.errors.some((error) => error.includes("LLM work stopped for this run"))).toBe(true);
    expect(deps.store.llmCalls).toHaveLength(1);
    expect(deps.store.llmCalls[0]).toMatchObject({ outcome: "timeout" });
    expect(deps.store.llmCalls[0]?.costUsd).toBeGreaterThan(0);
    // Not counted as a failed attempt: the events are simply retried next run.
    expect(await deps.store.eventsByStatus("pending_extraction", 10)).toHaveLength(3);
    expect(await deps.store.eventsByStatus("extraction_failed", 10)).toHaveLength(0);
  });

  it("skips Sonnet once the per-run escalation cap is used up", async () => {
    const deps = await createReplayDeps("fixtures/replay-basic");
    const capped = { ...deps.config, limits: { ...deps.config.limits, maxEscalationsPerRun: 0 } };
    const summary = await runPipeline({ ...deps, config: capped });
    expect(summary.llmCalls).toBe(3);
    expect(deps.store.llmCalls.every((call) => call.purpose === "extract")).toBe(true);
  });

  it("reserves each call before contacting the model and sees concurrent spend", async () => {
    const deps = await createReplayDeps("fixtures/replay-basic");
    const llm: PipelineDeps["llm"] = {
      async complete(request) {
        const reservation = deps.store.llmCalls.at(-1);
        expect(reservation).toMatchObject({
          outcome: "reserved",
          url: request.url,
          model: request.model,
        });
        expect(reservation?.costUsd).toBeGreaterThan(0);
        const other = await deps.store.reserveLlmCall(
          {
            runId: null,
            userId: "viewer",
            purpose: "score",
            model: request.model,
            url: "score",
            costUsd: 0.995,
            at: deps.now(),
          },
          { monthly: { since: deps.now(), budgetUsd: 1 } },
        );
        expect(other.ok).toBe(false);
        return deps.llm.complete(request);
      },
    };
    const summary = await runPipeline({ ...deps, llm, monthlyBudgetUsd: 1 });
    expect(summary.llmCalls).toBe(4);
    expect(deps.store.llmCalls.every((call) => call.outcome === "ok")).toBe(true);
    expect(deps.store.llmCalls.reduce((sum, c) => sum + c.costUsd, 0)).toBeCloseTo(
      summary.costUsd,
      6,
    );
  });

  it("revalidation skips discovery and leaves a pending backlog untouched", async () => {
    const deps = await createReplayDeps("fixtures/replay-basic");
    await runPipeline({ ...deps, monthlyBudgetUsd: 0 });
    const run = await runPipeline(deps, { revalidate: true });
    expect(run).toMatchObject({ sources: 0, itemsFetched: 0, llmCalls: 0, costUsd: 0 });
    expect(await deps.store.eventsByStatus("pending_extraction", 10)).toHaveLength(3);
    expect(deps.llm.requests).toHaveLength(0);
  });

  it("stops extraction at the monthly budget and says so", async () => {
    const deps = await createReplayDeps("fixtures/replay-basic");
    const summary = await runPipeline({ ...deps, monthlyBudgetUsd: 0 });
    expect(summary.llmCalls).toBe(0);
    expect(summary.errors.some((error) => error.includes("monthly budget"))).toBe(true);
    expect(await deps.store.eventsByStatus("pending_extraction", 10)).toHaveLength(3);
  });

  it("re-extracts link events only when an SSRF-guarded linkHttp is provided, fetching via linkHttp", async () => {
    const deps = await createReplayDeps("fixtures/replay-basic");
    await runPipeline(deps);
    const uniqueId = await deps.store.insertIfNew(
      {
        source: "link",
        sourceId: "https://example.test/link-only",
        canonicalUrl: "https://example.test/link-only",
        dedupeHash: null,
        title: "Link Only Event",
        organiser: null,
        type: "fellowship",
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
      deps.now(),
      { origin: "link", addedBy: "u1" },
    );
    if (uniqueId === null) throw new Error("link insert failed");
    const linkEvent = await deps.store.getEvent(uniqueId);
    if (linkEvent === null) throw new Error("missing link event");
    await deps.store.applyExtraction(uniqueId, { ...linkEvent }, "ready", deps.now());

    // Without linkHttp: link events are never requeued.
    expect(await deps.store.requeueForExtraction([uniqueId], deps.now())).toEqual([]);

    // With linkHttp: re-extraction fetches link events strictly through linkHttp, never deps.http.
    const fetchedViaLink: string[] = [];
    const fetchedViaPlain: string[] = [];
    const plainHttp = {
      getJson: deps.http.getJson.bind(deps.http),
      getText: async (url: string) => {
        fetchedViaPlain.push(url);
        return deps.http.getText(url);
      },
    };
    const linkHttp = {
      getJson: deps.http.getJson.bind(deps.http),
      getText: (url: string) => {
        fetchedViaLink.push(url);
        return Promise.reject(new Error("expected link fetcher"));
      },
    };
    await runPipeline({ ...deps, http: plainHttp, linkHttp }, { reextract: 1 });
    expect(fetchedViaLink).toEqual(["https://example.test/link-only"]);
    expect(fetchedViaPlain).not.toContain("https://example.test/link-only");
    // Restored to ready after the failed re-extraction fetch so it never disappears from feeds.
    expect((await deps.store.getEvent(uniqueId))?.status).toBe("ready");
  });

  it("skips weekly sources in live mode until 6 days have passed", async () => {
    const deps = await createReplayDeps("fixtures/replay-basic");
    let fetchCount = 0;
    const weeklyConfig = {
      ...deps.config,
      sources: [
        {
          kind: "rss" as const,
          name: "Weekly Opps",
          url: "https://opps.example.test/feed.xml",
          cadence: "weekly" as const,
        },
      ],
    };
    const rssXml = `<?xml version="1.0"?><rss version="2.0"><channel><title>Opps</title></channel></rss>`;
    const countingHttp = {
      getJson: () => Promise.reject(new Error("unused")),
      getText: () => {
        fetchCount++;
        return Promise.resolve(rssXml);
      },
    };
    const day0 = new Date("2026-12-01T08:00:00.000Z");
    const day2 = new Date("2026-12-03T08:00:00.000Z");
    const day7 = new Date("2026-12-08T08:00:00.000Z");

    await runPipeline({
      ...deps,
      config: weeklyConfig,
      sourceHttp: countingHttp,
      http: countingHttp,
      mode: "live",
      now: () => day0,
    });
    expect(fetchCount).toBe(1);

    // 2 days later -> skipped!
    await runPipeline({
      ...deps,
      config: weeklyConfig,
      sourceHttp: countingHttp,
      http: countingHttp,
      mode: "live",
      now: () => day2,
    });
    expect(fetchCount).toBe(1);

    // 7 days later -> fetched again!
    await runPipeline({
      ...deps,
      config: weeklyConfig,
      sourceHttp: countingHttp,
      http: countingHttp,
      mode: "live",
      now: () => day7,
    });
    expect(fetchCount).toBe(2);
  });
});

describe("monthlyBudgetFromEnv", () => {
  it("defaults to $10 and refuses nonsense", () => {
    expect(monthlyBudgetFromEnv({})).toBe(28);
    expect(monthlyBudgetFromEnv({ LLM_MONTHLY_BUDGET_USD: "2.5" })).toBe(2.5);
    expect(() => monthlyBudgetFromEnv({ LLM_MONTHLY_BUDGET_USD: "lots" })).toThrow();
  });
});

describe("pickForReextraction", () => {
  it("with prizesOnly, picks only events whose payoff the prize rules may change", async () => {
    const base = { origin: "scout", startsAt: "2027-01-01T00:00:00.000Z", isOnline: true };
    const ready = [
      { ...base, id: 1, type: "hackathon", payoff: 1, prizes: "$35 in cash: 1st $20" },
      { ...base, id: 2, type: "competition", payoff: 0, prizes: "Prize pool to be announced" },
      { ...base, id: 3, type: "hackathon", payoff: 2, prizes: "$26000+ in prizes since 2015" },
      { ...base, id: 4, type: "hackathon", payoff: null, prizes: "$30,000 total prizes" },
      // Unchanged: real prizes, a strong payoff its cash supports, not a contest, unrated in person.
      { ...base, id: 5, type: "hackathon", payoff: 1, prizes: "$500" },
      { ...base, id: 6, type: "hackathon", payoff: 2, prizes: "$10,000 in cash" },
      { ...base, id: 7, type: "meetup", payoff: 1, prizes: "Certificates" },
      { ...base, id: 8, type: "hackathon", payoff: null, prizes: null, isOnline: false },
      { ...base, id: 9, type: "hackathon", payoff: 1, prizes: "1 non-cash prize" },
    ];
    const store = { readyEvents: () => Promise.resolve(ready) } as unknown as PipelineDeps["store"];
    const picked = await pickForReextraction(store, new Date(), 20, { prizesOnly: true });
    expect([...picked].sort()).toEqual([1, 2, 3, 4]);
    expect(await pickForReextraction(store, new Date(), 20)).toHaveLength(9);
  });

  it("re-reads events never rated first, so repeated runs finish a rollout", async () => {
    const rated = "2026-12-09T00:00:00.000Z";
    const ready = [
      { id: 1, origin: "scout", startsAt: "2027-01-01T00:00:00.000Z", ratedAt: rated },
      { id: 2, origin: "scout", startsAt: "2027-03-01T00:00:00.000Z" },
      { id: 3, origin: "link", startsAt: null, ratedAt: rated },
      { id: 4, origin: "scout", startsAt: "2027-02-01T00:00:00.000Z" },
      // Re-read already but the page had nothing to rate: not picked again first.
      { id: 5, origin: "scout", startsAt: "2026-12-20T00:00:00.000Z", ratedAt: rated },
    ];
    const store = { readyEvents: () => Promise.resolve(ready) } as unknown as PipelineDeps["store"];
    expect(await pickForReextraction(store, new Date(), 10, { includeLinks: true })).toEqual([
      4, 2, 3, 5, 1,
    ]);
    expect(await pickForReextraction(store, new Date(), 2)).toEqual([4, 2]);
  });

  it("then re-reads the longest-ago extractions first, not the soonest events", async () => {
    const ready = [
      {
        id: 1,
        origin: "scout",
        startsAt: "2026-12-20T00:00:00.000Z",
        ratedAt: "2026-12-09T22:30:00.000Z",
      },
      {
        id: 2,
        origin: "scout",
        startsAt: "2027-03-01T00:00:00.000Z",
        ratedAt: "2026-12-09T19:00:00.000Z",
      },
      {
        id: 3,
        origin: "scout",
        startsAt: "2027-01-01T00:00:00.000Z",
        ratedAt: "2026-12-09T23:10:00.000Z",
      },
    ];
    const store = { readyEvents: () => Promise.resolve(ready) } as unknown as PipelineDeps["store"];
    expect(await pickForReextraction(store, new Date(), 10)).toEqual([2, 1, 3]);
  });
});

describe("runLimits", () => {
  const limits = { maxLlmCallsPerRun: 150, maxEscalationsPerRun: 10 } as ScoutConfig["limits"];
  it("keeps the normal limits for a scheduled run", () => {
    expect(runLimits(limits, undefined)).toEqual({
      limits,
      timeBudgetMs: EXTRACTION_TIME_BUDGET_MS,
    });
  });
  it("gives a re-extract run more time and N more calls, but the same escalation cap", () => {
    const { limits: raised, timeBudgetMs } = runLimits(limits, 100);
    expect(timeBudgetMs).toBe(REEXTRACT_TIME_BUDGET_MS);
    expect(raised.maxLlmCallsPerRun).toBe(250);
    expect(raised.maxEscalationsPerRun).toBe(10);
  });
  it("gives a revalidation run more time, but no extra calls (it makes none)", () => {
    expect(runLimits(limits, undefined, true)).toEqual({
      limits,
      timeBudgetMs: REEXTRACT_TIME_BUDGET_MS,
    });
  });
});
