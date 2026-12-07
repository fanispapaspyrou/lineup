/**
 * Curated city (SPEC "Architecture decisions"): currently focused on Athens plus "Other / anywhere".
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
];

/** The city luma-nearby always scouts, users or not. */
export const DEFAULT_CITY_ID = "athens";

export function cityById(id: string): City | undefined {
  return CITIES.find((city) => city.id === id);
}
