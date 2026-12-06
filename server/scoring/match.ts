import { createHash } from "node:crypto";
import { cityById } from "../../src/shared/cities.js";
import type { Profile, ProfileInput } from "../../src/shared/profile.js";
import { locationTier } from "../pipeline/normalize.js";
import type { LocationTier } from "../pipeline/types.js";
import { HORIZON_DAYS, type PublicEvent, type UserEventStatus } from "../store/store.js";

export { HORIZON_DAYS };

/** Free per-user rules (SPEC "Per-user scoring"): tier, hard pre-filters, heuristic order. */

const DAY_MS = 86_400_000;

/** Heuristic scores stay below 8, so a "Quick match" never counts as an 8+ match or a digest pick. */
export const MAX_HEURISTIC_SCORE = 7;

/**
 * Bump when the scoring method changes (prompt, card, model settings): every user's scores become
 * stale and are re-scored on their next feed visit or cron run. Changes the replay fixture keys.
 */
export const SCORING_VERSION = 5;

/** The fields scoring reads; editing anything else (name, social link) keeps scores fresh. */
export function profileHash(
  profile: Pick<ProfileInput, "cityId" | "formats" | "interests" | "goals"> & {
    age?: number | null;
  },
): string {
  const canonical = JSON.stringify({
    v: SCORING_VERSION,
    age: profile.age ?? null,
    city: profile.cityId,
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
export function tierFor(event: TierEvent, cityId: string | null): LocationTier {
  if (event.isOnline) return "online";
  const city = cityId === null ? undefined : cityById(cityId);
  if (city === undefined) return "abroad";
  if (event.scoutedCityId === city.id) return "local";
  const locationText = [event.locationText, event.city, event.country]
    .filter((part): part is string => part !== null && part !== "")
    .join(", ");
  return locationTier({ isOnline: false, locationText }, city).tier;
}

/** Not ended (end, else start, still ahead) and starting within the horizon. Undated events pass. */
export function inWindow(event: Pick<PublicEvent, "startsAt" | "endsAt">, now: Date): boolean {
  const end = event.endsAt ?? event.startsAt;
  if (end !== null && Date.parse(end) < now.getTime()) return false;
  if (event.startsAt !== null && Date.parse(event.startsAt) > now.getTime() + HORIZON_DAYS * DAY_MS)
    return false;
  return true;
}

/** Hard pre-filters: what this user never sees or pays to score. */
export function isCandidate(
  event: PublicEvent,
  profile: Pick<Profile, "cityId" | "formats">,
  tier: LocationTier,
  status: UserEventStatus | undefined,
  now: Date,
): boolean {
  if (status === "dismissed" || status === "hidden") return false;
  if (event.status !== "ready" || !inWindow(event, now)) return false;
  if (tier === "online" && !profile.formats.includes("online")) return false;
  if (tier === "abroad" && profile.cityId !== null && !profile.formats.includes("travel"))
    return false;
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
 * Free 0–7 score from interest overlap, location tier and how soon the event is. Orders the feed
 * until LLM scores land, and is the "Quick match" when the LLM is down or over budget.
 */
export function heuristicScore(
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
  else if (event.travelSupport !== null || profile.formats?.includes("travel") === true) score += 1;
  if (event.startsAt !== null && Date.parse(event.startsAt) - now.getTime() < 30 * DAY_MS)
    score += 1;
  return Math.max(0, Math.min(MAX_HEURISTIC_SCORE, score));
}
