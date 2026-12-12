import type { ScorecardData, ScorecardEvent, SourceHealthRow } from "../store/store.js";

/**
 * Per-source scorecard (npm run sources): what each source found, how much of it was real,
 * verified and wanted, and what reading it cost. The basis for keeping, tuning or cutting a source.
 */

/** Sources whose events live on their own site get one row per host (one per feed or page). */
const SPLIT_BY_HOST = new Set(["rss", "page", "ics"]);

/** The scorecard row an event counts under: the adapter, split by host for feeds and pages. */
export function sourceLabel(event: Pick<ScorecardEvent, "source" | "canonicalUrl">): string {
  if (!SPLIT_BY_HOST.has(event.source)) return event.source;
  try {
    const url = new URL(event.canonicalUrl);
    const host = url.hostname.replace(/^www\./, "");
    const group =
      host === "meetup.com" && event.source === "ics"
        ? /^\/([^/]+)\/events\//.exec(url.pathname)?.[1]
        : undefined;
    return group ? `meetup: ${group}` : `${event.source}: ${host}`;
  } catch {
    return event.source;
  }
}

export interface SourceScore {
  source: string;
  /** Scout events first seen in the window. */
  found: number;
  /** Ready status at report time, including events outside the feed window. */
  ready: number;
  /** Closed at report time. */
  closed: number;
  /** Read, and not a tech event. */
  rejected: number;
  /** Extraction failed three times. */
  failed: number;
  /** Not read yet. */
  pending: number;
  /** Ready events with complete dates, clock times and zone without warnings. */
  completeSchedules: number;
  /** Saves and Going marks by users. */
  saved: number;
  /** Dismissals and removals by users. */
  dismissed: number;
  /** Extraction and escalation spend on this source's pages, USD. */
  costUsd: number;
}

function empty(source: string): SourceScore {
  return {
    source,
    found: 0,
    ready: 0,
    closed: 0,
    rejected: 0,
    failed: 0,
    pending: 0,
    completeSchedules: 0,
    saved: 0,
    dismissed: 0,
    costUsd: 0,
  };
}

/** Scores every source in the data, most events first. */
export function sourceScorecard(data: ScorecardData): SourceScore[] {
  const costByUrl = new Map<string, number>();
  for (const call of data.extractionCalls) {
    costByUrl.set(call.url, (costByUrl.get(call.url) ?? 0) + call.costUsd);
  }
  const rows = new Map<string, SourceScore>();
  const labelById = new Map<number, string>();
  for (const event of data.events) {
    const label = sourceLabel(event);
    labelById.set(event.id, label);
    const row = rows.get(label) ?? empty(label);
    rows.set(label, row);
    row.found++;
    switch (event.status) {
      case "ready":
        row.ready++;
        if (
          event.startsAt !== null &&
          event.endsAt !== null &&
          !event.unverifiedFields.some((field) =>
            ["dates", "end date", "time", "timezone"].includes(field),
          )
        )
          row.completeSchedules++;
        break;
      case "closed":
        row.closed++;
        break;
      case "rejected":
        row.rejected++;
        break;
      case "extraction_failed":
        row.failed++;
        break;
      case "pending_extraction":
        row.pending++;
        break;
      case "duplicate":
        // Another source's listing of the same event was kept: counted as found only.
        break;
    }
    // A page read through the listing fallback is logged under its own "#listing" key.
    row.costUsd +=
      (costByUrl.get(event.canonicalUrl) ?? 0) +
      (costByUrl.get(`${event.canonicalUrl}#listing`) ?? 0);
  }
  for (const { eventId, status } of data.statuses) {
    const label = labelById.get(eventId);
    const row = label === undefined ? undefined : rows.get(label);
    if (row === undefined) continue;
    if (status === "saved" || status === "going") row.saved++;
    else row.dismissed++;
  }
  return [...rows.values()].sort((a, b) => b.found - a.found || a.source.localeCompare(b.source));
}

/** Below this many read events a source's percentages are too noisy to judge. */
const MIN_JUDGED = 5;

/**
 * Plain-language warnings for a source, worst first; empty when it looks healthy. "Nothing saved"
 * only means something once users save events from other sources (`anySaves`).
 */
export function sourceWarnings(score: SourceScore, anySaves = true): string[] {
  const read = score.ready + score.closed + score.rejected + score.failed;
  if (read < MIN_JUDGED) return [];
  const warnings: string[] = [];
  if (score.rejected / read >= 0.5) warnings.push("mostly not tech: filter it or cut it");
  if (score.failed / read >= 0.3) warnings.push("pages often unreadable");
  if (score.closed / read >= 0.5) warnings.push("mostly closed");
  if (score.ready >= MIN_JUDGED && score.completeSchedules / score.ready < 0.5) {
    warnings.push("few complete schedules");
  }
  if (anySaves && score.ready >= MIN_JUDGED && score.saved === 0 && score.costUsd > 0) {
    warnings.push("costs money, nothing saved yet");
  }
  return warnings;
}

function percent(part: number, whole: number): string {
  return whole === 0 ? "–" : `${String(Math.round((part / whole) * 100))}%`;
}

const COLUMNS: [string, number][] = [
  ["source", 32],
  ["found", 7],
  ["ready", 7],
  ["not tech", 10],
  ["closed", 8],
  ["failed", 8],
  ["timed", 10],
  ["saved", 7],
  ["dismissed", 11],
  ["cost", 0],
];

function row(cells: readonly string[]): string {
  return cells
    .map((cell, index) => {
      const width = COLUMNS[index]?.[1] ?? 0;
      return width === 0 ? cell : cell.padEnd(Math.max(width, cell.length + 1));
    })
    .join("")
    .trimEnd();
}

/** The report npm run sources prints. */
export function formatScorecard(
  scores: readonly SourceScore[],
  health: readonly SourceHealthRow[],
  days: number,
): string {
  const lines = [
    `Sources, events first seen in the last ${String(days)} days`,
    "(ready counts stored status, including past events. Timed shows the share of ready events with a start, end and no date, time or zone warnings.)",
    "",
    row(COLUMNS.map(([name]) => name)),
  ];
  const anySaves = scores.some((score) => score.saved > 0);
  for (const s of scores) {
    lines.push(
      row([
        s.source,
        String(s.found),
        String(s.ready),
        String(s.rejected),
        String(s.closed),
        String(s.failed),
        percent(s.completeSchedules, s.ready),
        String(s.saved),
        String(s.dismissed),
        `$${s.costUsd.toFixed(3)}`,
      ]),
    );
    for (const warning of sourceWarnings(s, anySaves)) lines.push(`    ! ${warning}`);
  }
  if (scores.length === 0) lines.push("(no scout events in this window)");
  const failing = health.filter((entry) => entry.consecutiveFailures > 0);
  lines.push("", "Failing sources (consecutive failed runs):");
  if (failing.length === 0) lines.push("  none");
  for (const entry of failing) {
    lines.push(
      `  ${entry.name}: ${String(entry.consecutiveFailures)} since ${entry.failingSince ?? "?"} (${(entry.lastError ?? "").slice(0, 80)})`,
    );
  }
  return lines.join("\n");
}
