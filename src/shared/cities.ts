/**
 * Curated cities (SPEC "Architecture decisions"): onboarding offers these plus "Other / anywhere".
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
}

export const CITIES: readonly City[] = [
  {
    id: "athens",
    name: "Athens",
    country: "Greece",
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
    id: "london",
    name: "London",
    country: "United Kingdom",
    timezone: "Europe/London",
    latitude: 51.5072,
    longitude: -0.1276,
    aliases: ["Shoreditch", "Canary Wharf", "Camden", "Westminster"],
  },
  {
    id: "berlin",
    name: "Berlin",
    country: "Germany",
    timezone: "Europe/Berlin",
    latitude: 52.52,
    longitude: 13.405,
    aliases: ["Kreuzberg", "Mitte", "Friedrichshain", "Neukölln", "Prenzlauer Berg"],
  },
  {
    id: "paris",
    name: "Paris",
    country: "France",
    timezone: "Europe/Paris",
    latitude: 48.8566,
    longitude: 2.3522,
    aliases: ["La Défense", "Station F"],
  },
  {
    id: "amsterdam",
    name: "Amsterdam",
    country: "Netherlands",
    timezone: "Europe/Amsterdam",
    latitude: 52.3676,
    longitude: 4.9041,
    aliases: [],
  },
  {
    id: "lisbon",
    name: "Lisbon",
    country: "Portugal",
    timezone: "Europe/Lisbon",
    latitude: 38.7223,
    longitude: -9.1393,
    aliases: ["Lisboa"],
  },
  {
    id: "new-york",
    name: "New York",
    country: "United States",
    timezone: "America/New_York",
    latitude: 40.7128,
    longitude: -74.006,
    aliases: ["NYC", "New York City", "Manhattan", "Brooklyn"],
  },
  {
    id: "san-francisco",
    name: "San Francisco",
    country: "United States",
    timezone: "America/Los_Angeles",
    latitude: 37.7749,
    longitude: -122.4194,
    aliases: ["SF", "San Francisco Bay Area", "Bay Area"],
  },
];

/** The city luma-nearby always scouts, users or not. */
export const DEFAULT_CITY_ID = "athens";

export function cityById(id: string): City | undefined {
  return CITIES.find((city) => city.id === id);
}
