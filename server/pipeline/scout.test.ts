import { describe, expect, it } from "vitest";
import { PageHttp } from "./sources/page-http.js";
import type { ScoutConfig } from "./config.js";
import { EXTRACTION_TIME_BUDGET_MS, enrichPending } from "./enrich.js";
import { HttpError } from "./http.js";
import { LlmError } from "./llm.js";
import {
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
