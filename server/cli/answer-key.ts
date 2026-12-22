import Anthropic from "@anthropic-ai/sdk";
import { readFile } from "node:fs/promises";
import { z } from "zod";
import { applyRules } from "../pipeline/filter.js";
import { loadScoutConfig } from "../pipeline/config.js";
import { enrichPending, monthStart, type EnrichStats } from "../pipeline/enrich.js";
import type { Http } from "../pipeline/http.js";
import { AnthropicLlm } from "../pipeline/llm.js";
import type { ScoutedEvent } from "../pipeline/types.js";
import { monthlyBudgetFromEnv } from "../pipeline/scout.js";
import { profileHash } from "../scoring/match.js";
import { scoreUser } from "../scoring/score-user.js";
import {
  answerKeySchema,
  factsFrom,
  gradeExtraction,
  gradeScore,
  tally,
  type FieldResult,
  type ScoreOutcome,
} from "../stats/answer-key.js";
import { MemoryStore } from "../store/memory.js";
import { SupabaseStore } from "../store/supabase.js";
import { profileInputSchema } from "../../src/shared/profile.js";

/**
 * npm run answer-key: runs the real extraction and scoring on the recorded answer-key pages
 * (fixtures/answer-key) with live Claude calls, and grades every labelled field. Costs about
 * $0.30 a run, capped at MAX_SPEND_USD. Nothing is written to the database.
 */
const MAX_SPEND_USD = 2;
const DIR = new URL("../../fixtures/answer-key/", import.meta.url);

const recordingSchema = z.object({
  recordedAt: z.string(),
  // The fields insertIfNew and extraction rely on; the rest is the recorded normalizeItem output.
  event: z.custom<ScoutedEvent>(
    (value) =>
      z
        .looseObject({
          source: z.string(),
          sourceId: z.string().nullable(),
          canonicalUrl: z.string(),
          title: z.string(),
          timezone: z.string(),
          tags: z.array(z.string()),
          unverifiedFields: z.array(z.string()),
        })
        .safeParse(value).success,
    "not a recorded ScoutedEvent",
  ),
  page: z.object({ url: z.string(), text: z.string(), links: z.array(z.string()) }),
});

const escapeHtml = (text: string): string =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Rebuilds a page the reader turns back into the recorded text and links. */
function pageHtml(text: string, links: readonly string[]): string {
  const paragraphs = text.split("\n").map((line) => `<p>${escapeHtml(line)}</p>`);
  const anchors = links.map((link) => `<a href="${escapeHtml(link)}"></a>`);
  return `<html><body>${paragraphs.join("")}${anchors.join("")}</body></html>`;
}

const apiKey = process.env.ANTHROPIC_API_KEY;
if (apiKey === undefined || apiKey === "") {
  console.error("ANTHROPIC_API_KEY is not set (.env): the answer key makes live Claude calls.");
  process.exit(2);
}

const key = answerKeySchema.parse(JSON.parse(await readFile(new URL("labels.json", DIR), "utf8")));
const recordings = new Map<string, z.infer<typeof recordingSchema>>();
for (const label of key.extraction) {
  const raw: unknown = JSON.parse(await readFile(new URL(`pages/${label.page}.json`, DIR), "utf8"));
  recordings.set(label.page, recordingSchema.parse(raw));
}
const first = recordings.values().next().value;
if (first === undefined) throw new Error("no answer-key pages");
// Statuses (closed or not) are judged as of the day the pages were recorded.
const now = new Date(first.recordedAt);

const config = await loadScoutConfig(
  new URL("../../config/sources.yaml", import.meta.url).pathname,
);
// Keep isolated field checks for historical pages even when discovery now filters them out.
const excluded = new Set<number>();
const store = new MemoryStore();
const html = new Map<string, string>();
const idByPage = new Map<string, number>();
for (const [page, recording] of recordings) {
  const rules = applyRules(recording.event, config, new Date(recording.recordedAt));
  html.set(recording.page.url, pageHtml(recording.page.text, recording.page.links));
  const id = await store.insertIfNew(recording.event, now);
  if (id === null) throw new Error(`${page}: duplicate event`);
  if (!rules.keep) {
    excluded.add(id);
    // A keyword rejection is final. Historical pages with labelled fields still exercise extraction.
    if (rules.reason.startsWith("excluded keyword")) {
      const row = await store.getEvent(id);
      if (!row) throw new Error("Missing answer-key event");
      await store.applyExtraction(id, row, "rejected", now);
    }
  }
  idByPage.set(page, id);
}
const http: Http = {
  getText: (url) => {
    const page = html.get(url);
    return page === undefined
      ? Promise.reject(new Error(`not recorded: ${url}`))
      : Promise.resolve(page);
  },
  getJson: (url) => Promise.reject(new Error(`not recorded: ${url}`)),
};

// These calls aren't written to llm_calls, so stay inside what is left of the live monthly cap.
let budgetUsd = MAX_SPEND_USD;
try {
  const live = SupabaseStore.fromEnv(process.env);
  const spent = await live.llmSpendSince(monthStart(new Date()));
  budgetUsd = Math.min(MAX_SPEND_USD, monthlyBudgetFromEnv(process.env) - spent);
} catch (error) {
  console.log(
    `note: live monthly spend not checked (${String(error)}); capped at $${String(MAX_SPEND_USD)}`,
  );
}
if (budgetUsd < 0.5) {
  console.error(`Only $${budgetUsd.toFixed(2)} left of this month's LLM budget: not running.`);
  process.exit(2);
}

const llm = new AnthropicLlm(new Anthropic({ apiKey, timeout: 90_000, maxRetries: 2 }), 90_000);
const errors: string[] = [];
const stats: EnrichStats = { llmCalls: 0, costUsd: 0, extracted: 0 };
// Pages don't depend on each other: a few lanes at once, sharing the budget through the store.
const LANES = 4;
const pageIds = [...idByPage.values()];
await Promise.all(
  Array.from({ length: LANES }, (_, lane) =>
    enrichPending(
      {
        config: {
          ...config,
          limits: {
            ...config.limits,
            maxLlmCallsPerRun: 60,
            maxEscalationsPerRun: Math.ceil(config.limits.maxEscalationsPerRun / LANES),
          },
        },
        store,
        http,
        llm,
        now: () => now,
        monthlyBudgetUsd: budgetUsd,
      },
      0,
      errors,
      stats,
      { onlyIds: pageIds.filter((_id, index) => index % LANES === lane) },
    ),
  ),
);

const results: { page: string; result: FieldResult }[] = [];
for (const label of key.extraction) {
  const id = idByPage.get(label.page);
  const event = id === undefined ? null : await store.getEvent(id);
  if (
    event === null ||
    event.status === "pending_extraction" ||
    event.status === "extraction_failed"
  ) {
    process.exitCode = 1;
    console.log(`${label.page}: not extracted (${event?.status ?? "missing"})`);
    continue;
  }
  for (const result of gradeExtraction(label, factsFrom(event, event.status))) {
    results.push({ page: label.page, result });
  }
}

// Only production survivors reach scoring. Isolated extraction was graded above.
for (const id of excluded) {
  const row = await store.getEvent(id);
  if (row?.status === "ready") {
    await store.requeueForExtraction([id], now);
    await store.applyExtraction(id, row, "rejected", now);
  }
}
const scoreResults: { page: string; profile: string; result: FieldResult }[] = [];
for (const [name, input] of Object.entries(key.profiles)) {
  const profile = profileInputSchema.parse(input);
  const userId = `answer-key-${name}`;
  await store.forUser(userId).saveProfile(profile, profileHash(profile), now);
  await scoreUser({ store, llm, now: () => now, monthlyBudgetUsd: budgetUsd }, userId);
  const scores = new Map((await store.scoresFor(userId)).map((score) => [score.eventId, score]));
  for (const label of key.scores.filter((entry) => entry.profile === name)) {
    const id = idByPage.get(label.page);
    const score = id === undefined ? undefined : scores.get(id);
    const outcome: ScoreOutcome =
      score === undefined || score.model === "heuristic" ? "hidden" : score.score;
    scoreResults.push({ page: label.page, profile: name, result: gradeScore(label, outcome) });
  }
}

console.log(
  `Answer key: ${String(key.extraction.length)} pages, ${String(key.scores.length)} score pairs`,
);
console.log(`(${key.reviewed})\n`);
console.log("field      correct  missed  wrong");
for (const [field, row] of tally([...results, ...scoreResults].map((entry) => entry.result))) {
  console.log(
    `${field.padEnd(11)}${String(row.correct).padEnd(9)}${String(row.missed).padEnd(8)}${String(row.wrong)}`,
  );
}
const misses = [...results, ...scoreResults].filter((entry) => entry.result.grade !== "correct");
if (misses.length > 0) console.log("\nNot correct:");
for (const entry of misses) {
  const who = "profile" in entry ? ` for ${String(entry.profile)}` : "";
  console.log(
    `  ${entry.page}${who}: ${entry.result.field} ${entry.result.grade}: got ${entry.result.got}, want ${entry.result.want}`,
  );
}
const spent = store.llmCalls.reduce((sum, call) => sum + call.costUsd, 0);
console.log(`\n${String(store.llmCalls.length)} Claude calls, $${spent.toFixed(3)}`);
for (const error of errors) console.log(`note: ${error}`);
