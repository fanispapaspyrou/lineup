import type { Store } from "../store/store.js";
import { localDate } from "./dates.js";
import { foldText } from "./normalize.js";
import type { StoredEvent } from "./types.js";

/**
 * The name two listings of one event share: folded, with whole-word years removed ("nwHacks 2027",
 * "nwHacks", "DevFest 2026 Ahlen" and "DevFest Ahlen 2026" all agree). No fuzzy matching: similar
 * names are different events ("LA Hacks" is not "Firebird Hacks").
 */
export function yearlessTitle(title: string): string {
  return foldText(title)
    .replace(/\b20\d\d\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Same local start date (in each listing's own zone) and the same year-less title; null: never merged. */
export function duplicateKey(
  event: Pick<StoredEvent, "title" | "startsAt" | "timezone">,
): string | null {
  if (event.startsAt === null) return null;
  const title = yearlessTitle(event.title);
  if (title === "") return null;
  return `${localDate(event.startsAt, event.timezone)}|${title}`;
}

/** How much a listing tells: its filled fields, then fewer unverified ones, then a longer summary. */
function detail(event: StoredEvent): [number, number, number] {
  const fields: unknown[] = [
    event.organiser,
    event.endsAt,
    event.registerUrl,
    event.prizes,
    event.accessType,
    event.city,
    event.country,
    event.registerSteps,
    event.applyDeadline,
    event.resultsDate,
    event.cost,
    event.travelSupport,
    event.eligibility,
    event.summary,
    event.participation,
    event.skillLevel,
    event.selectivity,
    event.expectedSize,
    event.perks,
    event.payoff,
    event.handsOn,
  ];
  const filled = fields.filter((value) => value !== null).length + (event.tags.length > 0 ? 1 : 0);
  return [filled, -event.unverifiedFields.length, event.summary?.length ?? 0];
}

function moreDetailed(a: StoredEvent, b: StoredEvent): number {
  const [x, y] = [detail(a), detail(b)];
  for (let index = 0; index < x.length; index++) {
    const diff = (y[index] ?? 0) - (x[index] ?? 0);
    if (diff !== 0) return diff;
  }
  return a.id - b.id;
}

/**
 * Listings in different cities are different events, whatever their name ("Hack Night" in two
 * cities, one role posted in London and Zurich). A missing city never conflicts: Devpost often
 * lists none where MLH has one. Countries aren't compared: sources spell them too differently
 * ("CA" and "Canada").
 */
function samePlace(a: StoredEvent, b: StoredEvent): boolean {
  return a.city === null || b.city === null || foldText(a.city) === foldText(b.city);
}

const DAY_MS = 86_400_000;

/**
 * One hackathon listed a day apart: MLH gives placeholder times that fall on the next local day
 * where Devpost has the right one. Only for the same year-less name in the same named city.
 */
function nextDayTwin(a: StoredEvent, b: StoredEvent): boolean {
  return (
    a.type === "hackathon" &&
    b.type === "hackathon" &&
    a.source !== b.source &&
    a.city !== null &&
    b.city !== null &&
    a.startsAt !== null &&
    b.startsAt !== null &&
    Math.abs(Date.parse(a.startsAt) - Date.parse(b.startsAt)) <= DAY_MS
  );
}

export interface DuplicateGroup {
  keep: StoredEvent;
  drop: StoredEvent[];
}

/**
 * Ready scout events listed more than once (two sources, or one source under two titles), each
 * with the copy to keep: the one with more details. Link events are private and never merged.
 */
export function findDuplicates(events: readonly StoredEvent[]): DuplicateGroup[] {
  const groups = new Map<string, StoredEvent[]>();
  for (const event of events) {
    if (event.status !== "ready" || event.origin !== "scout") continue;
    if (duplicateKey(event) === null) continue;
    const key = yearlessTitle(event.title);
    groups.set(key, [...(groups.get(key) ?? []), event]);
  }
  const found: DuplicateGroup[] = [];
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    // Fullest first: each listing joins the first kept copy in the same place, or starts its own.
    const merged: DuplicateGroup[] = [];
    for (const event of [...group].sort(moreDetailed)) {
      const match = merged.find(
        ({ keep }) =>
          samePlace(keep, event) &&
          (duplicateKey(keep) === duplicateKey(event) || nextDayTwin(keep, event)),
      );
      if (match === undefined) merged.push({ keep: event, drop: [] });
      else match.drop.push(event);
    }
    found.push(...merged.filter(({ drop }) => drop.length > 0));
  }
  return found;
}

/**
 * Merges every duplicate among the ready events: the extra copies become `duplicate` (kept as
 * tombstones so the scout never re-adds them) and users' Save / Going / Dismiss move to the kept
 * copy. Returns how many copies were merged away.
 */
export async function mergeDuplicates(store: Store, now: Date): Promise<number> {
  let merged = 0;
  for (const { keep, drop } of findDuplicates(await store.readyEvents(now))) {
    for (const event of drop) {
      if (await store.mergeDuplicate(event.id, keep.id, now)) merged++;
    }
  }
  return merged;
}
