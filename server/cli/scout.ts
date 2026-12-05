import { appendFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import {
  createLiveDeps,
  createReplayDeps,
  runPipeline,
  type RunSummary,
} from "../pipeline/scout.js";

// npm run scout (live, Supabase + Anthropic) | npm run scout:replay (offline fixtures, MemoryStore).
const { values } = parseArgs({
  options: {
    config: { type: "string", default: "config/sources.yaml" },
    replay: { type: "string" },
  },
});

/** Set by GitHub Actions: the run's counts and cost show up on its page. */
async function writeStepSummary(markdown: string): Promise<void> {
  const path = process.env.GITHUB_STEP_SUMMARY;
  if (path !== undefined && path !== "") await appendFile(path, markdown);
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

try {
  const deps =
    values.replay === undefined
      ? await createLiveDeps(values.config, process.env)
      : await createReplayDeps(values.replay);
  const summary = await runPipeline(deps);
  // stdout stays a single JSON summary line.
  console.log(JSON.stringify(summary));
  await writeStepSummary(summaryMarkdown(summary));
  if (summary.failed) process.exitCode = 1;
} catch (error) {
  // Message only, no stack: Actions logs are public.
  const text = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  console.error(`scout failed: ${text}`);
  await writeStepSummary(`### Scout run failed\n\n${text}\n`);
  process.exitCode = 1;
}
