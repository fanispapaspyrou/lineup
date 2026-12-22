const REGION_NAMES = new Intl.DisplayNames(["en"], { type: "region" });

/** Other ways pages write a country, folded to lower case. Two-letter codes are handled below. */
const COUNTRY_SPELLINGS = new Map(
  Object.entries({
    "United States": ["usa", "u.s.a.", "u.s.", "united states of america"],
    "United Kingdom": ["uk", "u.k.", "great britain", "england", "scotland", "wales"],
    "United Arab Emirates": ["uae", "u.a.e."],
    Netherlands: ["the netherlands", "nld", "nederland", "holland"],
    Greece: ["ελλάδα", "ελλαδα", "hellas", "grc", "hellenic republic"],
    Cyprus: ["κύπρος", "κυπρος"],
    Italy: ["italia"],
    Germany: ["deutschland"],
    Spain: ["españa"],
    Switzerland: ["schweiz", "suisse", "svizzera"],
    Austria: ["österreich"],
    Poland: ["polska"],
    Czechia: ["czech republic"],
    Turkey: ["türkiye"],
  }).flatMap(([name, spellings]) => spellings.map((spelling) => [spelling, name] as const)),
);

/**
 * Local spellings of a city whose English name we show. Spellings only: a suburb ("Chalandri")
 * keeps its own name, and src/shared/cities.ts decides which home it belongs to.
 */
const CITY_SPELLINGS = new Map(
  Object.entries({
    Athens: ["athina", "αθήνα", "αθηνα"],
    Thessaloniki: ["θεσσαλονίκη", "θεσσαλονικη", "thessalonica", "salonika"],
    Patras: ["patra", "patrai", "πάτρα", "πατρα"],
    Heraklion: ["iraklio", "iraklion", "ηράκλειο", "ηρακλειο"],
    Ioannina: ["ιωάννινα", "ιωαννινα"],
    Larissa: ["larisa", "λάρισα", "λαρισα"],
    Volos: ["βόλος", "βολος"],
    Nicosia: ["lefkosia", "λευκωσία", "λευκωσια"],
    Brussels: ["bruxelles", "brussel"],
    Copenhagen: ["københavn"],
    Belgrade: ["beograd"],
    Cologne: ["köln"],
    Krakow: ["kraków"],
    Lisbon: ["lisboa"],
    Milan: ["milano"],
    Montreal: ["montréal"],
    Munich: ["münchen"],
    Prague: ["praha"],
    Rome: ["roma"],
    "The Hague": ["den haag"],
    Vienna: ["wien"],
    Warsaw: ["warszawa"],
    Würselen: ["wuerselen"],
    Zurich: ["zürich"],
  }).flatMap(([name, spellings]) => spellings.map((spelling) => [spelling, name] as const)),
);

const key = (text: string): string => text.normalize("NFC").trim().toLowerCase();

/** One English name per country: "USA", "US" and "United States" → "United States". */
export function countryName(country: string | null): string | null {
  if (country === null) return null;
  const known = COUNTRY_SPELLINGS.get(key(country));
  if (known !== undefined) return known;
  if (!/^[a-z]{2}$/i.test(country.trim())) return country;
  const code = country.trim().toUpperCase();
  try {
    const name = REGION_NAMES.of(code);
    if (name === undefined || name === code) return country;
    return COUNTRY_SPELLINGS.get(key(name)) ?? name;
  } catch {
    return country;
  }
}

/** One English name per city: "Athina" and "Αθήνα" → "Athens". Unknown cities are unchanged. */
export function cityName(city: string | null): string | null {
  return city === null ? null : (CITY_SPELLINGS.get(key(city)) ?? city);
}
