import { createHash } from "node:crypto";
import { CITIES, cityById, type City } from "../../src/shared/cities.js";
import { zonedToUtc } from "./dates.js";
import type { LocationTier, ScoutedEvent, SourceItem } from "./types.js";

const TRACKING_PARAMS = /^(utm_.*|ref|ref_src|fbclid|gclid|mc_cid|mc_eid)$/i;

/** Canonical form used for dedupe: https, lowercase host, no hash, no tracking params, sorted query. */
export function canonicalUrl(url: string): string {
  const parsed = new URL(url);
  if (parsed.protocol === "http:") parsed.protocol = "https:";
  parsed.hash = "";
  parsed.hostname = parsed.hostname.toLowerCase().replace(/^www\./, "");
  for (const key of [...parsed.searchParams.keys()]) {
    if (TRACKING_PARAMS.test(key)) parsed.searchParams.delete(key);
  }
  parsed.searchParams.sort();
  if (parsed.pathname.length > 1 && parsed.pathname.endsWith("/")) {
    parsed.pathname = parsed.pathname.replace(/\/+$/, "");
  }
  return parsed.toString();
}

/**
 * A link for people to open: tracking and hash removed, but host and scheme as the page wrote them.
 * Some sites answer only on www (or only on http), so `canonicalUrl`, made for comparing, breaks them.
 */
export function cleanLink(url: string): string {
  const parsed = new URL(url);
  const canonical = new URL(canonicalUrl(url));
  canonical.protocol = parsed.protocol;
  if (parsed.hostname.toLowerCase().startsWith("www.")) {
    canonical.hostname = parsed.hostname.toLowerCase();
  }
  return canonical.toString();
}

/**
 * The link that opens an event's page. `canonicalUrl` drops "www.", so the registration link shows
 * how the site really spells itself: the same page is linked as written, and a www site keeps its www.
 */
export function publicUrl(event: { canonicalUrl: string; registerUrl: string | null }): string {
  if (event.registerUrl === null) return event.canonicalUrl;
  try {
    if (canonicalUrl(event.registerUrl) === event.canonicalUrl) return event.registerUrl;
    const page = new URL(event.canonicalUrl);
    if (new URL(event.registerUrl).hostname !== `www.${page.hostname}`) return event.canonicalUrl;
    page.hostname = `www.${page.hostname}`;
    return page.toString();
  } catch {
    return event.canonicalUrl;
  }
}

/** Lowercase, accents removed, punctuation collapsed to single spaces. */
export function foldText(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** Whole-word (or whole-phrase) match, case- and accent-insensitive. */
export function containsPhrase(haystack: string, phrase: string): boolean {
  const needle = foldText(phrase);
  if (needle === "") return false;
  return ` ${foldText(haystack)} `.includes(` ${needle} `);
}

/** Hash of title, start date and organiser: catches the same event listed under two URLs. */
export function dedupeHash(
  title: string,
  startDate: string | null,
  organiser: string | null,
): string {
  return createHash("sha256")
    .update([foldText(title), startDate ?? "", foldText(organiser ?? "")].join("|"))
    .digest("hex");
}

// Region codes Intl names that are not countries: EU, Eurozone, UN, outlying/unknown regions, pseudo-locales.
const NOT_COUNTRIES = /^(EU|EZ|UN|Q[M-Z]|X[A-Z]|ZZ)$/;
// Short and older forms listings use that Intl does not produce.
const COUNTRY_ALIASES = [
  "USA",
  "US",
  "U.S.",
  "U.S.A.",
  "UK",
  "UAE",
  "Turkey",
  "Czech Republic",
  "Ivory Coast",
  "Kosovo",
];

/** Folded English names of every country (from Intl, no list to maintain) plus common short forms. */
const COUNTRY_NAMES: ReadonlySet<string> = (() => {
  const names = new Intl.DisplayNames(["en"], { type: "region" });
  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const found = new Set<string>(COUNTRY_ALIASES.map(foldText));
  for (const a of letters) {
    for (const b of letters) {
      const code = a + b;
      if (NOT_COUNTRIES.test(code)) continue;
      const name = names.of(code);
      if (name !== undefined && name !== code) found.add(foldText(name));
    }
  }
  return found;
})();

/**
 * True when a comma-separated part of the text is exactly another country's name
 * ("Athens, Georgia, United States"). Whole parts only: Athens venues and streets are often named
 * after countries ("Panama Street", "Cyprus embassy"), and "us" is an ordinary word.
 */
function namesOtherCountry(text: string, home: string): boolean {
  const homeFolded = foldText(home);
  return text
    .split(",")
    .map(foldText)
    .some((part) => part !== homeFolded && COUNTRY_NAMES.has(part));
}

/** The home a tier is measured from: a curated city, or a country-level home. */
export type Home = Pick<City, "name" | "country" | "aliases" | "countryAliases" | "countrywide">;

export function locationTier(
  item: Pick<SourceItem, "isOnline" | "locationText">,
  home: Home,
): { tier: LocationTier; certain: boolean } {
  if (item.isOnline) return { tier: "online", certain: true };
  const countryNames = [home.country, ...(home.countryAliases ?? [])];
  const hasCountry = countryNames.some((name) => containsPhrase(item.locationText, name));
  // A country-level home ("Elsewhere in Greece") has no city to be local in: inside its country
  // is country tier, outside it is abroad.
  if (home.countrywide === true) {
    return hasCountry ? { tier: "country", certain: true } : { tier: "abroad", certain: true };
  }
  // Aliases cover other spellings and the metro area ("Athina", "Glyfada"); the city alone is ambiguous.
  const hasCity = [home.name, ...home.aliases].some((name) =>
    containsPhrase(item.locationText, name),
  );
  if (hasCity && hasCountry) return { tier: "local", certain: true };
  if (hasCountry) return { tier: "country", certain: true };
  if (hasCity) {
    // The home city's name in another country (Athens, Georgia, United States) is abroad.
    if (namesOtherCountry(item.locationText, home.country))
      return { tier: "abroad", certain: true };
    // A city name alone is ambiguous (Athens, GA): keep it local but flag it.
    return { tier: "local", certain: false };
  }
  return { tier: "abroad", certain: true };
}

/** The curated city an in-person event is certainly in, from its location text. */
export function matchCity(
  item: Pick<SourceItem, "isOnline" | "locationText">,
  cities: readonly City[] = CITIES,
): City | null {
  if (item.isOnline) return null;
  for (const city of cities) {
    const { tier, certain } = locationTier(item, city);
    if (tier === "local" && certain) return city;
  }
  return null;
}

export function normalizeItem(item: SourceItem): ScoutedEvent {
  const unverified = new Set(item.unverifiedFields);
  const scouted = item.scoutedCityId === undefined ? undefined : cityById(item.scoutedCityId);

  // Sources like Devpost list dates without times or zones. Until the page is extracted they are
  // read in the zone the source states (Luma), else the scouted city's zone for in-person events
  // (or the curated city the location names), else UTC; only a source-stated zone is unflagged.
  const zoneCity = (item.isOnline ? undefined : scouted) ?? matchCity(item);
  const timezone = item.schedule?.timezone ?? item.timezone ?? zoneCity?.timezone ?? "UTC";
  const listingText =
    item.schedule === undefined
      ? item.listingText
      : JSON.stringify({ title: item.title, location: item.locationText, ...item.schedule });
  if (!item.schedule?.endsAt && (item.startDate !== null || item.endDate !== null))
    unverified.add("time");
  if (
    item.schedule?.assumedZone ||
    (!item.schedule && item.timezone === undefined && item.startDate !== null)
  )
    unverified.add("timezone");

  return {
    source: item.source,
    sourceId: item.sourceId,
    canonicalUrl: canonicalUrl(item.url),
    dedupeHash:
      item.startDate === null ? null : dedupeHash(item.title, item.startDate, item.organiser),
    title: item.title,
    organiser: item.organiser,
    type: item.type,
    startsAt:
      item.schedule?.startsAt ??
      (item.startDate === null ? null : zonedToUtc(item.startDate, "00:00:00", timezone)),
    endsAt:
      item.schedule?.endsAt ??
      (item.endDate === null ? null : zonedToUtc(item.endDate, "23:59:59", timezone)),
    timezone,
    locationText: item.locationText,
    isOnline: item.isOnline,
    scoutedCityId: scouted?.id ?? null,
    accessType: item.accessType,
    registerUrl: item.registerUrl,
    prizes: item.prizes,
    tags: item.tags,
    unverifiedFields: [...unverified],
    ...(listingText === undefined ? {} : { listingText }),
  };
}
