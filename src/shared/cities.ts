/**
 * Curated cities and country-level homes (SPEC "Architecture decisions").
 * Shared by the SPA and the server, so this file must stay free of imports.
 */
export interface City {
  id: string;
  name: string;
  country: string;
  timezone: string;
  latitude: number;
  longitude: number;
  /** Other names that count as the city: local spellings and metro-area towns. */
  aliases: string[];
  /** Other names that count as the country ("Ελλάδα" for Greece). */
  countryAliases?: string[];
  /** True when this home means anywhere in the country, not the named city. */
  countrywide?: boolean;
}

/**
 * Homes with full local coverage. Every other home is in beta: few local sources yet, so the
 * lineup there leans on online and travel picks.
 */
const FULL_COVERAGE = new Set(["athens"]);

export function isBetaHome(home: City): boolean {
  return !FULL_COVERAGE.has(home.id);
}

/** How a home reads in a sentence: "Athens, Greece", or "Greece (outside the listed cities)". */
export function homeLabel(home: City): string {
  return home.countrywide === true
    ? `${home.country} (outside the listed cities)`
    : `${home.name}, ${home.country}`;
}

const GREECE_ALIASES = ["Ελλάδα", "Hellas", "Hellenic Republic"];

export const CITIES: readonly City[] = [
  {
    id: "athens",
    name: "Athens",
    country: "Greece",
    countryAliases: GREECE_ALIASES,
    timezone: "Europe/Athens",
    latitude: 37.9838,
    longitude: 23.7275,
    aliases: [
      "Athina",
      "Αθήνα",
      "Glyfada",
      "Glifada",
      "Kifisia",
      "Marousi",
      "Maroussi",
      "Chalandri",
      "Halandri",
      "Nea Ionia",
      "Nea Filadelfia",
      "Elliniko",
      "Piraeus",
      "Peiraias",
      "Kallithea",
      "Neo Psychiko",
      "Psychiko",
      "Nea Smyrni",
      "Palaio Faliro",
      "Vouliagmeni",
      "Spata",
      "Dafni",
    ],
  },
  {
    id: "thessaloniki",
    name: "Thessaloniki",
    country: "Greece",
    countryAliases: GREECE_ALIASES,
    timezone: "Europe/Athens",
    latitude: 40.6401,
    longitude: 22.9444,
    aliases: [
      "Θεσσαλονίκη",
      "Thessalonica",
      "Salonika",
      "Saloniki",
      "Kalamaria",
      "Sykies",
      "Stavroupoli",
      "Pylaia",
      "Thermi",
    ],
  },
  {
    id: "patras",
    name: "Patras",
    country: "Greece",
    countryAliases: GREECE_ALIASES,
    timezone: "Europe/Athens",
    latitude: 38.2466,
    longitude: 21.7346,
    aliases: ["Patra", "Patrai", "Πάτρα", "Πατρα", "Rion", "Vrachneika", "Psathopyrgos"],
  },
  {
    id: "heraklion",
    name: "Heraklion",
    country: "Greece",
    countryAliases: GREECE_ALIASES,
    timezone: "Europe/Athens",
    latitude: 35.3387,
    longitude: 25.1442,
    aliases: ["Iraklion", "Iraklio", "Ηράκλειο", "Candia", "Nea Alikarnassos"],
  },
  {
    id: "ioannina",
    name: "Ioannina",
    country: "Greece",
    countryAliases: GREECE_ALIASES,
    timezone: "Europe/Athens",
    latitude: 39.665,
    longitude: 20.8508,
    aliases: ["Giannina", "Giannena", "Ιωάννινα", "Γιάννενα", "Γιάννινα", "Katsikas"],
  },
  {
    id: "larissa",
    name: "Larissa",
    country: "Greece",
    countryAliases: GREECE_ALIASES,
    timezone: "Europe/Athens",
    latitude: 39.639,
    longitude: 22.4191,
    aliases: ["Larisa", "Λάρισα", "Λαρισα"],
  },
  {
    id: "volos",
    name: "Volos",
    country: "Greece",
    countryAliases: GREECE_ALIASES,
    timezone: "Europe/Athens",
    latitude: 39.3588,
    longitude: 22.9503,
    aliases: ["Βόλος", "Portaria", "Makrinitsa"],
  },
];

/** Country-level homes: a real home for people outside the curated cities. */
export const COUNTRY_HOMES: readonly City[] = [
  {
    id: "greece",
    name: "Elsewhere in Greece",
    country: "Greece",
    countryAliases: GREECE_ALIASES,
    timezone: "Europe/Athens",
    latitude: 39.0742,
    longitude: 21.8243,
    aliases: [],
    countrywide: true,
  },
];

/** Every selectable home: curated cities first, then country-level homes. */
export const HOME_PLACES: readonly City[] = [...CITIES, ...COUNTRY_HOMES];

/** The city luma-nearby always scouts, users or not. */
export const DEFAULT_CITY_ID = "athens";

/** A curated city only: country-level homes are never scouting targets. */
export function cityById(id: string): City | undefined {
  return CITIES.find((city) => city.id === id);
}

/** A selectable home: a curated city or a country-level home. */
export function homeById(id: string): City | undefined {
  return HOME_PLACES.find((home) => home.id === id);
}
