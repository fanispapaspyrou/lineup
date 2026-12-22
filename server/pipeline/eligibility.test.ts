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

  it("reads the wordings Devpost, MLH and job boards really use", () => {
    const both = ["undergrad", "grad"];
    const cases: [string, number | null, number | null, string[]][] = [
      ["Students only; above legal age of majority in country of residence", 18, null, []],
      ["College students only; above legal age of majority", 18, null, both],
      // Contradictory organiser ticks, and an explicit age: neither may add an 18+ rule.
      ["High school students only; above legal age of majority", null, null, ["high_school"]],
      ["Ages 12 and over; rules also list 'Above legal age of majority'", 12, null, []],
      ["Students aged 16+ studying in Singapore", 16, null, []],
      ["Students 16 and over", 16, null, []],
      ["Under 36 years of age", null, 35, []],
      ["Students in Grades 5-8 at GEAR", null, 14, []],
      ["Students in grades 9-12", null, null, ["high_school"]],
      ["Any student in high school or university", null, null, ["high_school", ...both]],
      [
        "Current students (high school, undergraduate, graduate)",
        null,
        null,
        ["high_school", ...both],
      ],
      ["Undergraduate college students from India", null, null, ["undergrad"]],
      ["Under-graduate students", null, null, ["undergrad"]],
      ["Enrolled in a Bachelor's degree or above in CS", null, null, both],
      ["MSc students (graduation research)", null, null, ["grad"]],
      ["Students from recognised colleges across India", null, null, both],
      // Not a limit on who may come.
      ["Participants not of legal age need parental consent", null, null, []],
      ["Must be over the age of majority or have a guardian", null, null, []],
      ["Hackers from grades 6-8 and 9-12", null, null, ["high_school"]],
      ["Teachers of grades 5-8", null, null, []],
      // Limits the database accepts: 10 to 100, lowest first.
      ["Students in grades 1-3", null, 10, []],
      ["Grades 5-8; volunteers must be 18+", null, 14, []],
      ["Ages 13+, grades 1-6", null, 12, []],
      ["Open to students, university staff and faculty", null, null, []],
      ["High school students only, hosted at Columbia University", null, null, ["high_school"]],
    ];
    for (const [text, minAge, maxAge, audience] of cases) {
      const parsed = parseEligibility(text);
      expect({ ...parsed, audience: [...parsed.audience].sort() }, text).toEqual({
        minAge,
        maxAge,
        audience: [...audience].sort(),
      });
    }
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
