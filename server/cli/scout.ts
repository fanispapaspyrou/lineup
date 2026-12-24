import { appendFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import {
  createLiveDeps,
  createReplayDeps,
  runPipeline,
  type RunSummary,
} from "../pipeline/scout.js";
import {
  mailFromEnv,
  sendDueDigests,
  type DigestDeps,
  type DigestRunSummary,
} from "../digest/digest.js";
import { OutboxMailer, ResendMailer } from "../digest/mailer.js";
import { scoreAllUsers } from "../scoring/score-user.js";

/** Cron scoring stops starting new users after this, so digests always get their turn. */
const CRON_SCORING_BUDGET_MS = 20 * 60_000;

// npm run scout (live, Supabase + Anthropic) | npm run scout:replay (offline fixtures, MemoryStore).
const { values } = parseArgs({
  options: {
    config: { type: "string", default: "config/sources.yaml" },
    replay: { type: "string" },
    /** Re-extract up to N ready events with the current prompt (after a prompt or schema change). */
    reextract: { type: "string" },
    /** With --reextract: only events whose payoff the prize rules may change (issue #45). */
    "prizes-only": { type: "boolean", default: false },
    /** With --reextract: only events read from a listing because their page was blocked. */
    "listing-only": { type: "boolean", default: false },
    /** Re-check every ready event's stored answer with the current validation rules (no LLM calls). */
    revalidate: { type: "boolean", default: false },
  },
});

const reextract = values.reextract === undefined ? undefined : Number(values.reextract);
if (reextract !== undefined && !(Number.isInteger(reextract) && reextract > 0)) {
  console.error("--reextract needs a positive whole number of events");
  process.exit(2);
}
if ((values["prizes-only"] || values["listing-only"]) && reextract === undefined) {
  console.error("--prizes-only and --listing-only need --reextract N");
  process.exit(2);
}
if (reextract !== undefined && values.revalidate) {
  console.error("use either --reextract N or --revalidate, not both");
  process.exit(2);
}

/** Set by GitHub Actions: the run's counts and cost show up on its page. */
async function writeStepSummary(markdown: string): Promise<void> {
  const path = process.env.GITHUB_STEP_SUMMARY;
  if (path !== undefined && path !== "") await appendFile(path, markdown);
}

// Actions logs and step summaries are public. Diagnostics can include private
// source URLs, provider responses and arbitrary page content.
function publicSummary<T extends { errors: string[] }>(summary: T): T {
  if (process.env.GITHUB_ACTIONS !== "true" || summary.errors.length === 0) return summary;
  return { ...summary, errors: [`${String(summary.errors.length)} diagnostic entries`] };
}

function summaryMarkdown(summary: RunSummary): string {
  const lines = [
    `### Scout run (${summary.mode})`,
    "",
    `| sources | fetched | filtered out | new | extracted | LLM calls | cost |`,
    `| --- | --- | --- | --- | --- | --- | --- |`,
    `| ${String(summary.sources)} | ${String(summary.itemsFetched)} | ${String(summary.itemsFiltered)} | ${String(summary.itemsNew)} | ${String(summary.extracted)} | ${String(summary.llmCalls)} | $${summary.costUsd.toFixed(4)} |`,
    "",
  ];
  if (summary.errors.length > 0) {
    lines.push("**Notes and errors**", "", ...summary.errors.map((error) => `- ${error}`), "");
  }
  return lines.join("\n");
}

function digestMarkdown(digests: DigestRunSummary | string): string {
  if (typeof digests === "string") return `### Digests\n\nskipped: ${digests}\n`;
  const errors = digests.errors.length > 0 ? ` (${digests.errors.join("; ")})` : "";
  return `### Digests\n\n${String(digests.due)} due: ${String(digests.sent)} sent, ${String(digests.logged)} logged (owner-only), ${String(digests.empty)} with nothing new, ${String(digests.failed)} failed${errors}\n`;
}

try {
  const deps =
    values.replay === undefined
      ? await createLiveDeps(values.config, process.env)
      : await createReplayDeps(values.replay);
  const run = await runPipeline(
    deps,
    reextract !== undefined
      ? {
          reextract,
          prizesOnly: values["prizes-only"],
          listingOnly: values["listing-only"],
        }
      : { revalidate: values.revalidate },
  );
  const summary = publicSummary(run);
  if (values.revalidate) {
    console.log(JSON.stringify(summary));
    await writeStepSummary(summaryMarkdown(summary));
  } else {
    // Then score new events for every onboarded user (SPEC "When it runs: Cron").
    // 20 min after up to ~18 min of extraction keeps the job inside its 45-minute limit.
    // Passing runId keeps cron calls out of users' daily interactive scoring allowance.
    const scoringStart = Date.now();
    const scoring = await scoreAllUsers(deps, CRON_SCORING_BUDGET_MS, summary.runId);
    const scoringMs = Date.now() - scoringStart;
    const scoringUsage = ((100 * scoringMs) / CRON_SCORING_BUDGET_MS).toFixed(1);
    // Then send due daily/weekly digests (SPEC "Architecture decisions: GitHub Actions cron").
    let digestDeps: DigestDeps | string;
    if (values.replay === undefined) {
      const mail = mailFromEnv(process.env);
      digestDeps =
        "error" in mail
          ? mail.error
          : {
              store: deps.store,
              mailer: new ResendMailer(mail.apiKey, mail.from),
              mail: mail.config,
              now: deps.now,
            };
    } else {
      digestDeps = {
        store: deps.store,
        mailer: new OutboxMailer(),
        mail: {
          mode: "all",
          ownerEmail: null,
          unsubscribeSecret: "replay-unsubscribe-secret-not-for-live",
          appUrl: "http://localhost:5173",
        },
        now: deps.now,
      };
    }
    const digests =
      typeof digestDeps === "string" ? digestDeps : publicSummary(await sendDueDigests(digestDeps));
    // stdout stays a single JSON summary line.
    console.log(JSON.stringify({ ...summary, scoring, scoringMs, digests }));
    await writeStepSummary(
      `${summaryMarkdown(summary)}\n${digestMarkdown(digests)}\n### Scoring\n\n${String(summary.escalations)} extraction escalations. Scoring took ${(scoringMs / 1000).toFixed(1)} s (${scoringUsage}% of the 20-minute window).\n\n${String(scoring.users)} users${scoring.failed > 0 ? ` (${String(scoring.failed)} failed)` : ""}, ${String(scoring.llmScored)} LLM-scored, ${String(scoring.heuristic)} quick matches${scoring.notes.length > 0 ? ` (${scoring.notes.join("; ")})` : ""}\n`,
    );
  }
  if (summary.failed) process.exitCode = 1;
} catch (error) {
  const text = process.env.GITHUB_ACTIONS === "true" ? "Pipeline failure" : String(error);
  console.error(`scout failed: ${text}`);
  await writeStepSummary(`### Scout run failed\n\n${text}\n`);
  process.exitCode = 1;
}
