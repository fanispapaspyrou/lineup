import { describe, expect, it } from "vitest";
import { cityName, countryName } from "./places.js";

describe("place names", () => {
  it("shows one English name per country", () => {
    const spellings: [string, string][] = [
      ["USA", "United States"],
      ["US", "United States"],
      ["United States", "United States"],
      ["UK", "United Kingdom"],
      ["GB", "United Kingdom"],
      ["England", "United Kingdom"],
      ["GR", "Greece"],
      ["Ελλάδα", "Greece"],
      ["UAE", "United Arab Emirates"],
      ["NLD", "Netherlands"],
      ["TR", "Turkey"],
      ["Italia", "Italy"],
      ["Rwanda", "Rwanda"],
      ["XX", "XX"],
    ];
    for (const [written, shown] of spellings) expect(countryName(written), written).toBe(shown);
    expect(countryName(null)).toBeNull();
  });

  it("shows one English name per city and leaves suburbs and unknown cities alone", () => {
    const spellings: [string, string][] = [
      ["Athina", "Athens"],
      ["Αθήνα", "Athens"],
      ["Athens", "Athens"],
      ["Patra", "Patras"],
      ["Warszawa", "Warsaw"],
      ["Zürich", "Zurich"],
      ["Chalandri", "Chalandri"],
      ["Rio, Patras", "Rio, Patras"],
      ["Katowice", "Katowice"],
    ];
    for (const [written, shown] of spellings) expect(cityName(written), written).toBe(shown);
    expect(cityName(null)).toBeNull();
  });
});
