import { describe, expect, it } from "vitest";
import { parseEligibility } from "./eligibility.js";

describe("parseEligibility: children's events and open-ended ages", () => {
  it("hides kids-only events from anyone older, though their lower age isn't a valid one", () => {
    const kids: [string, number][] = [
      ["Kids aged 6 to 13", 13],
      ["For kids aged 6-13; one parent RSVPs", 13],
      ["Children 6–13 years old", 13],
      ["Ages 8-12", 12],
      ["Για παιδιά ηλικίας 6 έως 13 ετών", 13],
      ["Παιδιά 9–13 ετών", 13],
    ];
    for (const [text, maxAge] of kids) {
      expect(parseEligibility(text), text).toEqual({ minAge: null, maxAge, audience: [] });
    }
  });

  it("keeps teen and adult ranges as they were", () => {
    expect(parseEligibility("Ages 13 to 18 only; high school students only")).toEqual({
      minAge: 13,
      maxAge: 18,
      audience: ["high_school"],
    });
    expect(parseEligibility("Ages 15-25, based anywhere in Europe")).toEqual({
      minAge: 15,
      maxAge: 25,
      audience: [],
    });
    // Not ages: team sizes and counts.
    expect(parseEligibility("Teams of 2 to 5 members").maxAge).toBeNull();
    expect(parseEligibility("Ομάδες 2-4 ατόμων").maxAge).toBeNull();
    expect(parseEligibility("Επαγγελματίες με εμπειρία 3–15 ετών").maxAge).toBeNull();
  });

  it("reads 'aged 19 and over' as a lower bound, so juniors and seniors divisions hide no one", () => {
    expect(parseEligibility("Ages 15 and over").minAge).toBe(15);
    expect(parseEligibility("Student builders, must be 18 or over").minAge).toBe(18);
    expect(parseEligibility("18 years old and above").minAge).toBe(18);
    // Scores and counts aren't ages.
    for (const text of [
      "TOEFL iBT 90 and above",
      "Average grade 70 and above",
      "Companies with 50 employees and over",
    ]) {
      expect(parseEligibility(text).minAge, text).toBeNull();
    }
    // VianuCTF: a junior (under 19) and a senior (19 and over) division: open to every age.
    expect(parseEligibility("Students; Seniors aged 19 and over; Juniors under 19")).toEqual({
      minAge: null,
      maxAge: null,
      audience: [],
    });
  });
});
