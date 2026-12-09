import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { profileInputSchema } from "../../src/shared/profile.js";
import {
  answerKeySchema,
  gradeExtraction,
  gradeScore,
  localDay,
  tally,
  type ExtractedFacts,
  type ExtractionLabel,
} from "./answer-key.js";

const facts: ExtractedFacts = {
  status: "ready",
  start: "2027-01-08",
  end: "2027-01-10",
  deadline: null,
  access: "application",
  online: false,
  city: "Toronto",
  unverified: [],
};

const label: ExtractionLabel = {
  page: "mlh-hackcanada",
  note: "test",
  status: ["closed"],
  start: ["2027-01-08"],
  end: ["2027-01-10"],
  deadline: ["2026-12-07"],
  access: ["application"],
  online: false,
  city: ["toronto"],
};

describe("answer key grading", () => {
  it("grades each labelled field: correct, missed (left empty) or wrong (shown as fact)", () => {
    const grades = gradeExtraction(label, facts);
    expect(grades.map((result) => [result.field, result.grade])).toEqual([
      ["status", "wrong"],
      ["start", "correct"],
      ["end", "correct"],
      ["deadline", "missed"],
      ["access", "correct"],
      ["online", "correct"],
      ["city", "correct"],
    ]);
    expect(grades[0]).toMatchObject({ got: "ready", want: "closed" });
    expect(tally(grades).get("status")).toEqual({ correct: 0, missed: 0, wrong: 1 });
  });

  it("accepts 'none' only when the label allows it, and skips fields it doesn't judge", () => {
    const thin: ExtractionLabel = { page: "p", note: "n", status: ["ready"], deadline: [null] };
    expect(gradeExtraction(thin, facts).map((result) => result.grade)).toEqual([
      "correct",
      "correct",
    ]);
    const invented = gradeExtraction(thin, { ...facts, deadline: "2026-12-31" });
    expect(invented[1]).toMatchObject({ field: "deadline", grade: "wrong", want: "none" });
  });

  it("reads dates as the event's local day", () => {
    expect(localDay("2026-11-12T02:00:00.000Z", "America/New_York")).toBe("2026-11-11");
    expect(localDay("2026-11-12T02:00:00.000Z", "Europe/Athens")).toBe("2026-11-12");
    expect(localDay(null, "UTC")).toBeNull();
  });

  it("grades scores against a range or 'hidden'", () => {
    const pair = { profile: "p", page: "x", note: "n" };
    expect(gradeScore({ ...pair, expect: [6, 10] }, 7).grade).toBe("correct");
    expect(gradeScore({ ...pair, expect: [6, 10] }, 4).grade).toBe("wrong");
    expect(gradeScore({ ...pair, expect: [6, 10] }, "hidden").grade).toBe("wrong");
    expect(gradeScore({ ...pair, expect: "hidden" }, "hidden").grade).toBe("correct");
  });
});

describe("committed answer key", () => {
  const dir = new URL("../../fixtures/answer-key/", import.meta.url);
  const key = answerKeySchema.parse(JSON.parse(readFileSync(new URL("labels.json", dir), "utf8")));

  it("has a recorded page for every label and valid profiles for every score pair", () => {
    const pages = new Set(key.extraction.map((entry) => entry.page));
    expect(pages.size).toBe(key.extraction.length);
    for (const page of pages) expect(existsSync(new URL(`pages/${page}.json`, dir))).toBe(true);
    for (const input of Object.values(key.profiles)) profileInputSchema.parse(input);
    for (const pair of key.scores) {
      expect(pages.has(pair.page)).toBe(true);
      expect(Object.keys(key.profiles)).toContain(pair.profile);
    }
  });
});
