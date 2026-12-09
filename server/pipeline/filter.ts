import type { ScoutConfig } from "./config.js";
import { containsPhrase } from "./normalize.js";
import type { ScoutedEvent } from "./types.js";

const DAY_MS = 24 * 60 * 60 * 1000;
/**
 * Standalone 4-digit calendar years (2000–2099), with optional abbreviated range ("2025-26" / "2025/26").
 * Allows normal punctuation like "2022," or "2022.", while ignoring numbers/currencies ("€2024", "2000€", "2000 EUR", "2000k", "2024.50").
 */
const TITLE_YEAR =
  /(?<![\d$€£¥,.])(20\d{2})(?:\s*[-–/]\s*(\d{2})(?![\d]))?(?!(?:\d|[,.]\d|\s?(?:k\b|[€$£¥]|(?:eur|usd|gbp)\b)))/gi;

/**
 * True when an event title names one or more 4-digit years and every named year is strictly before
 * the current calendar year (e.g. "Tech and the City AUEB 2022, ..." in 2026). Returns false when
 * no year is named or any named year is current/future (e.g. "2025-2026" or "2025-26").
 */
export function hasOnlyPastYear(title: string, now: Date): boolean {
  const years: number[] = [];
  for (const match of title.matchAll(TITLE_YEAR)) {
    const startYear = Number(match[1]);
    years.push(startYear);
    if (match[2] !== undefined) {
      const endYear = Math.floor(startYear / 100) * 100 + Number(match[2]);
      if (endYear >= startYear) years.push(endYear);
    }
  }
  if (years.length === 0) return false;
  const currentYear = now.getUTCFullYear();
  return years.every((year) => year < currentYear);
}

export type FilterResult = { keep: true } | { keep: false; reason: string };

/**
 * Free global rule filter (SPEC "Ingestion" step 3). Runs before any paid call.
 * Unknown dates are kept (and flagged elsewhere) rather than guessed away.
 */
/** How much of a broad feed's post text is searched for a topic (excerpts sit at the top). */
const TOPIC_TEXT_CHARS = 2_000;

/** Link targets (apply forms on docs.google.com, ...) say nothing about a post's topic. */
const URL = /\b(?:https?:\/\/|www\.)\S+/gi;

/** True when the post's title, categories or text name one of the tech topics (or its plural). */
export function namesTopic(event: ScoutedEvent, topics: readonly string[]): boolean {
  const body = (event.listingText ?? "").replace(URL, " ").slice(0, TOPIC_TEXT_CHARS);
  const text = [event.title, ...event.tags, body];
  return topics.some((topic) =>
    [topic, `${topic}s`, `${topic}es`].some((form) =>
      text.some((part) => containsPhrase(part, form)),
    ),
  );
}

export function applyRules(
  event: ScoutedEvent,
  config: ScoutConfig,
  now: Date,
  options: { topicFilter?: boolean } = {},
): FilterResult {
  if (!config.eventTypes.includes(event.type)) {
    return { keep: false, reason: `type ${event.type} not wanted` };
  }

  // Broad feeds list every field: their "fellowship" or "scholarship" says nothing about tech.
  if (options.topicFilter === true && !namesTopic(event, config.keywords.topics)) {
    return { keep: false, reason: "broad feed post names no tech topic" };
  }

  const searchable = [event.title, event.organiser ?? "", ...event.tags];
  const matches = (keyword: string): boolean =>
    searchable.some((text) => containsPhrase(text, keyword));

  const excluded = config.keywords.exclude.find(matches);
  if (excluded !== undefined) return { keep: false, reason: `excluded keyword "${excluded}"` };

  // The event's type counts as an include match too: "hackathon" in the list keeps "DeltaHacks"
  // (type hackathon) even though its title never says the word. Exclusions are checked against the
  // text only, so excluding a type's name never drops a whole type (use eventTypes for that).
  const typeName = event.type.replace(/_/g, " ");
  const included = (keyword: string): boolean =>
    matches(keyword) || containsPhrase(typeName, keyword);
  if (config.keywords.include.length > 0 && !config.keywords.include.some(included)) {
    return { keep: false, reason: "no include keyword" };
  }

  if (event.endsAt !== null && Date.parse(event.endsAt) < now.getTime()) {
    return { keep: false, reason: "already ended" };
  }

  if (event.startsAt === null && event.endsAt === null && hasOnlyPastYear(event.title, now)) {
    return { keep: false, reason: "past year in title" };
  }

  const windowEnd = now.getTime() + config.dateWindowDays * DAY_MS;
  if (event.startsAt !== null && Date.parse(event.startsAt) > windowEnd) {
    return {
      keep: false,
      reason: `starts after the ${String(config.dateWindowDays)}-day window`,
    };
  }

  return { keep: true };
}
