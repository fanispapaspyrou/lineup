import type { ActivityDay } from "../store/store.js";

/** The UTC calendar day of a time, as YYYY-MM-DD (the user_activity.day format). */
export function utcDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function addDays(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return utcDay(date);
}

export interface WeekCount {
  /** First day of the 7-day window (inclusive). */
  from: string;
  /** Last day of the 7-day window (inclusive). */
  to: string;
  active: number;
}

export interface ActiveUserStats {
  /** The UTC day the windows end on (counted so far, so today's numbers are still growing). */
  today: string;
  /** Distinct users active today. */
  dau: number;
  /** Distinct users active in the last 7 days, today included. */
  wau: number;
  /** Distinct users active in the last 30 days, today included. */
  mau: number;
  /** WAU for each of the last `weeks` 7-day windows ending today, oldest first. */
  weekly: WeekCount[];
}

/** How far back activity must be read to compute the stats for `weeks` weekly windows. */
export function lookbackStart(today: Date, weeks: number): string {
  return addDays(utcDay(today), -(Math.max(30, 7 * weeks) - 1));
}

function distinctUsers(rows: readonly ActivityDay[], from: string, to: string): number {
  const users = new Set<string>();
  for (const row of rows) if (row.day >= from && row.day <= to) users.add(row.userId);
  return users.size;
}

/** Active = at least one signed-in API request that UTC day (recorded in user_activity). */
export function activeUserStats(
  rows: readonly ActivityDay[],
  now: Date,
  weeks = 8,
): ActiveUserStats {
  const today = utcDay(now);
  const weekly: WeekCount[] = [];
  for (let index = weeks - 1; index >= 0; index--) {
    const to = addDays(today, -7 * index);
    const from = addDays(to, -6);
    weekly.push({ from, to, active: distinctUsers(rows, from, to) });
  }
  return {
    today,
    dau: distinctUsers(rows, today, today),
    wau: distinctUsers(rows, addDays(today, -6), today),
    mau: distinctUsers(rows, addDays(today, -29), today),
    weekly,
  };
}

function change(previous: number, current: number): string {
  if (previous === 0) return current === 0 ? "" : "  (new)";
  const percent = Math.round(((current - previous) / previous) * 100);
  return `  (${percent >= 0 ? "+" : ""}${String(percent)}%)`;
}

/** Plain-text report for npm run stats. */
export function formatStats(stats: ActiveUserStats): string {
  const lines = [
    `Active users (UTC, up to ${stats.today}; active = signed in and used the app that day)`,
    "",
    `  Today (DAU):          ${String(stats.dau)}`,
    `  Last 7 days (WAU):    ${String(stats.wau)}`,
    `  Last 30 days (MAU):   ${String(stats.mau)}`,
    "",
    "Weekly active users, rolling 7-day windows ending today:",
    "",
  ];
  let previous: number | null = null;
  for (const week of stats.weekly) {
    const trend = previous === null ? "" : change(previous, week.active);
    lines.push(`  ${week.from} → ${week.to}   ${String(week.active).padStart(5)}${trend}`);
    previous = week.active;
  }
  return lines.join("\n");
}
