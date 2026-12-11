import { createHash } from "node:crypto";
import { CITIES, cityById, homeById } from "../../src/shared/cities.js";
import { OPPORTUNITY_TYPES, type Profile, type ProfileInput } from "../../src/shared/profile.js";
import { hasTravelFunding } from "../../src/shared/travel.js";
import { parseEligibility } from "../pipeline/eligibility.js";
import { hasOnlyPastYear } from "../pipeline/filter.js";
import { containsPhrase, locationTier } from "../pipeline/normalize.js";
import type { LocationTier } from "../pipeline/types.js";
import { HORIZON_DAYS, type PublicEvent, type UserEventStatus } from "../store/store.js";
import { HIGH_PAYOFF_TYPES } from "./prompt.js";

export { HORIZON_DAYS };

/** Free per-user rules (SPEC "Per-user scoring"): tier, hard pre-filters, heuristic order. */

const DAY_MS = 86_400_000;
/** Opportunities with an application deadline within this many days match "Closing soon". */
export const CLOSING_SOON_DAYS = 14;

/** Heuristic scores stay below 8, so a "Quick match" never counts as an 8+ match or a digest pick. */
export const MAX_HEURISTIC_SCORE = 7;

/**
 * Bump when the scoring method changes (prompt, card, model settings): every user's scores become
 * stale and are re-scored on their next feed visit or cron run. Changes the replay fixture keys.
 */
export const SCORING_VERSION = 11;

/** The fields scoring reads; editing anything else (name, social link) keeps scores fresh. */
export function profileHash(
  profile: Pick<ProfileInput, "cityId" | "formats" | "interests" | "goals"> & {
    age?: number | null;
    stage?: ProfileInput["stage"];
    opportunityTypes?: readonly string[];
  },
): string {
  const types =
    profile.opportunityTypes !== undefined && profile.opportunityTypes.length > 0
      ? [...profile.opportunityTypes].sort()
      : [...OPPORTUNITY_TYPES].sort();
  const canonical = JSON.stringify({
    v: SCORING_VERSION,
    age: profile.age ?? null,
    city: profile.cityId,
    stage: profile.stage ?? null,
    types,
    formats: [...profile.formats].sort(),
    interests: [...profile.interests].sort(),
    goals: profile.goals,
  });
  return createHash("sha256").update(canonical).digest("hex").slice(0, 16);
}

type TierEvent = Pick<
  PublicEvent,
  "isOnline" | "locationText" | "city" | "country" | "scoutedCityId"
>;

/**
 * Where the event is for this user. Users with no curated city ("Other / anywhere") have no home,
 * so every in-person event is "abroad" for them (but never hidden: see isCandidate).
 */
const REGION_NAMES = new Intl.DisplayNames(["en"], { type: "region" });

/** A two-letter country code as its English name ("GR" -> "Greece"); anything else unchanged. */
export function countryName(country: string | null): string | null {
  if (country === null || !/^[a-z]{2}$/i.test(country.trim())) return country;
  const code = country.trim().toUpperCase();
  try {
    const name = REGION_NAMES.of(code);
    return name === undefined || name === code ? country : name;
  } catch {
    return country;
  }
}

export function tierFor(stored: TierEvent, cityId: string | null): LocationTier {
  if (stored.isOnline) return "online";
  // Extraction sometimes copies a code ("gr" from Meetup's address): read it as the country.
  const event = { ...stored, country: countryName(stored.country) };
  const home = cityId === null ? undefined : homeById(cityId);
  if (home === undefined) return "abroad";
  // Found by the home city's own scouting: local when extraction confirms the home country (and
  // not another curated city: "Thessaloniki, Greece" from an Athens listing), or names no place
  // other than the home city. A suburb the aliases don't list ("Zografou, Greece") stays local;
  // "Berlin" with no country, Athens GA or any other country falls through to the text checks.
  if (home.countrywide !== true && event.scoutedCityId === home.id) {
    const has = (text: string | null, names: readonly string[]): boolean =>
      text !== null && names.some((name) => containsPhrase(text, name));
    const homeCountry = has(event.country, [home.country, ...(home.countryAliases ?? [])]);
    const noCountry = event.country === null || event.country === "";
    const noCity = event.city === null || event.city === "";
    const homeCity = has(event.city, [home.name, ...home.aliases]);
    const otherCity = CITIES.some(
      (city) => city.id !== home.id && has(event.city, [city.name, ...city.aliases]),
    );
    if (!otherCity && (homeCountry || (noCountry && (noCity || homeCity)))) return "local";
  }
  // A hidden address still has a country when a city source found it ("Venue" + scouted in Athens).
  // Use that scouting evidence only when extraction found no explicit place, so an Athens listing for
  // "Athens, Georgia" or Berlin can't be pulled back into Greece by its source city.
  const scouted = event.scoutedCityId === null ? undefined : cityById(event.scoutedCityId);
  const explicitPlace =
    (event.city !== null && event.city !== "") || (event.country !== null && event.country !== "");
  // The scouted city itself with no country ("Larissa" from a Larissa source, country null) is in
  // that city's country: extraction often leaves the country out. Only when the location text is
  // empty or ends with that city: "Classic Center, Athens, GA" or "Larissa, Georgia" (a state or
  // another country after the city) is never pulled into Greece.
  const isScoutedCity = (text: string): boolean =>
    scouted !== undefined &&
    [scouted.name, ...scouted.aliases].some((name) => containsPhrase(text, name));
  const lastPart = event.locationText.split(",").at(-1)?.trim() ?? "";
  const namesScoutedCity =
    event.city !== null &&
    (event.country === null || event.country === "") &&
    isScoutedCity(event.city) &&
    (lastPart === "" || isScoutedCity(lastPart));
  const locationText = [
    event.locationText,
    event.city,
    event.country,
    ...(explicitPlace && !namesScoutedCity ? [] : [scouted?.name, scouted?.country]),
  ]
    .filter((part): part is string => part !== undefined && part !== null && part !== "")
    .join(", ");
  return locationTier({ isOnline: false, locationText }, home).tier;
}

/**
 * Deadline-first visibility window:
 * - Closed if `applyDeadline` or `endsAt ?? startsAt` is in the past.
 * - Active if `applyDeadline` is still ahead (even when `startsAt` is null or > HORIZON_DAYS away),
 *   or when `startsAt` is null / within HORIZON_DAYS.
 */
export function inWindow(
  event: Pick<PublicEvent, "startsAt" | "endsAt"> & {
    applyDeadline?: string | null;
    title?: string;
  },
  now: Date,
): boolean {
  const nowMs = now.getTime();
  const deadlineMs =
    event.applyDeadline !== undefined && event.applyDeadline !== null
      ? Date.parse(event.applyDeadline)
      : null;
  if (deadlineMs !== null && deadlineMs < nowMs) return false;
  const end = event.endsAt ?? event.startsAt;
  if (end !== null && Date.parse(end) < nowMs) return false;
  if (
    deadlineMs === null &&
    end === null &&
    event.title !== undefined &&
    hasOnlyPastYear(event.title, now)
  ) {
    return false;
  }
  const hasFutureDeadline = deadlineMs !== null && deadlineMs >= nowMs;
  if (
    !hasFutureDeadline &&
    event.startsAt !== null &&
    Date.parse(event.startsAt) > nowMs + HORIZON_DAYS * DAY_MS
  )
    return false;
  return true;
}

/** True when the event has an application deadline between now and CLOSING_SOON_DAYS ahead. */
export function isClosingSoon(
  event: Pick<PublicEvent, "applyDeadline">,
  now: Date,
  days = CLOSING_SOON_DAYS,
): boolean {
  if (event.applyDeadline === null) return false;
  const delta = Date.parse(event.applyDeadline) - now.getTime();
  return delta >= 0 && delta <= days * DAY_MS;
}

/**
 * Free hard pre-filters: what this user never sees or pays Haiku to score.
 * Checks dismissed/hidden, deadline-first window, format/travel, opportunity types, and verified
 * age/stage limits (falling back to parsing `eligibility` on older rows).
 */
export function isCandidate(
  event: PublicEvent,
  profile: Pick<Profile, "cityId" | "formats"> & {
    age?: number | null;
    stage?: Profile["stage"];
    opportunityTypes?: readonly string[];
  },
  tier: LocationTier,
  status: UserEventStatus | undefined,
  now: Date,
): boolean {
  if (status === "dismissed" || status === "hidden") return false;
  if (event.status !== "ready" || !inWindow(event, now)) return false;
  if (tier === "online" && !profile.formats.includes("online")) return false;
  if (tier === "abroad" && profile.cityId !== null && !profile.formats.includes("travel"))
    return false;
  if (
    profile.opportunityTypes !== undefined &&
    profile.opportunityTypes.length > 0 &&
    event.type !== "other" &&
    !profile.opportunityTypes.includes(event.type)
  ) {
    return false;
  }
  const hasStoredEligibility =
    event.minAge !== null || event.maxAge !== null || event.audience.length > 0;
  const parsed = hasStoredEligibility
    ? { minAge: event.minAge, maxAge: event.maxAge, audience: event.audience }
    : parseEligibility(event.eligibility);
  if (profile.age !== undefined && profile.age !== null) {
    if (parsed.minAge !== null && profile.age < parsed.minAge) return false;
    if (parsed.maxAge !== null && profile.age > parsed.maxAge) return false;
  }
  if (
    profile.stage !== undefined &&
    profile.stage !== null &&
    parsed.audience.length > 0 &&
    !parsed.audience.includes(profile.stage)
  ) {
    return false;
  }
  return true;
}

function fold(text: string): string {
  return text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Whole-word match, so "ai" doesn't match "maintain". */
function mentions(text: string, phrase: string): boolean {
  return new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRegExp(phrase)}($|[^\\p{L}\\p{N}])`, "u").test(
    text,
  );
}

/** How many of the user's interests the event's tags, title or summary mention. */
export function interestMatches(
  event: Pick<PublicEvent, "title" | "summary" | "tags">,
  interests: readonly string[],
): number {
  const text = fold([event.title, event.summary ?? "", ...event.tags].join(" | "));
  return interests.filter((interest) => mentions(text, fold(interest.trim()))).length;
}

/**
 * Free pre-rank from interest overlap, location tier, the event-level payoff rating and how soon
 * the event is. Uncapped: it picks which candidates get AI-scored first, so it must keep
 * separating events that would all show as 7 (most strong candidates do).
 */
export function preRank(
  event: PublicEvent,
  profile: Pick<Profile, "interests"> & { formats?: readonly string[] },
  tier: LocationTier,
  now: Date,
): number {
  let score = 1;
  const matches = interestMatches(event, profile.interests);
  score += matches === 0 ? 0 : matches === 1 ? 2 : 3;
  if (tier === "local") score += 2;
  else if (tier === "online" || tier === "country") score += 1;
  else if (hasTravelFunding(event.travelSupport) || profile.formats?.includes("travel") === true)
    score += 1;
  // Top-payoff programmes get one extra pre-ranker point so a rare internship or fellowship abroad
  // still beats an ordinary but on-topic weekend hackathon abroad into the paid-scoring shortlist.
  // Without a stored rating, programme types count as top payoff and everything else as modest.
  const payoff = event.payoff ?? (HIGH_PAYOFF_TYPES.has(event.type) ? 3 : 1);
  score += payoff + (payoff === 3 ? 1 : 0);
  if (event.startsAt !== null && Date.parse(event.startsAt) - now.getTime() < 30 * DAY_MS)
    score += 1;
  return Math.max(0, score);
}

/** The pre-rank capped to 0–7: the "Quick match" shown when the LLM is down or over budget. */
export function heuristicScore(
  event: PublicEvent,
  profile: Pick<Profile, "interests"> & { formats?: readonly string[] },
  tier: LocationTier,
  now: Date,
): number {
  return Math.min(MAX_HEURISTIC_SCORE, preRank(event, profile, tier, now));
}
