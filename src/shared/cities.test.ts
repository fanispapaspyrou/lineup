import { describe, expect, it } from "vitest";
import { HOME_PLACES, isBetaHome } from "./cities.ts";

describe("isBetaHome", () => {
  it("marks every home except Athens as beta", () => {
    const beta = HOME_PLACES.filter(isBetaHome).map((home) => home.id);
    expect(beta).not.toContain("athens");
    expect(beta).toEqual(HOME_PLACES.map((home) => home.id).filter((id) => id !== "athens"));
    expect(beta).toContain("thessaloniki");
    expect(beta).toContain("greece");
  });
});
