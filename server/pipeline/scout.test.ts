import { describe, expect, it } from "vitest";
import { createReplayDeps, monthlyBudgetFromEnv, runPipeline } from "./scout.js";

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

  it("is idempotent: a second run inserts and pays for nothing", async () => {
    const deps = await createReplayDeps("fixtures/replay-basic");
    await runPipeline(deps);
    const second = await runPipeline(deps);
    expect(second).toMatchObject({ itemsNew: 0, llmCalls: 0, extracted: 0 });
  });

  it("skips Sonnet once the per-run escalation cap is used up", async () => {
    const deps = await createReplayDeps("fixtures/replay-basic");
    const capped = { ...deps.config, limits: { ...deps.config.limits, maxEscalationsPerRun: 0 } };
    const summary = await runPipeline({ ...deps, config: capped });
    expect(summary.llmCalls).toBe(3);
    expect(deps.store.llmCalls.every((call) => call.purpose === "extract")).toBe(true);
  });

  it("stops extraction at the monthly budget and says so", async () => {
    const deps = await createReplayDeps("fixtures/replay-basic");
    const summary = await runPipeline({ ...deps, monthlyBudgetUsd: 0 });
    expect(summary.llmCalls).toBe(0);
    expect(summary.errors.some((error) => error.includes("monthly budget"))).toBe(true);
    expect(await deps.store.eventsByStatus("pending_extraction", 10)).toHaveLength(3);
  });
});

describe("monthlyBudgetFromEnv", () => {
  it("defaults to $10 and refuses nonsense", () => {
    expect(monthlyBudgetFromEnv({})).toBe(10);
    expect(monthlyBudgetFromEnv({ LLM_MONTHLY_BUDGET_USD: "2.5" })).toBe(2.5);
    expect(() => monthlyBudgetFromEnv({ LLM_MONTHLY_BUDGET_USD: "lots" })).toThrow();
  });
});
