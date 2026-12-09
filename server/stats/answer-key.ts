import { z } from "zod";
import type { AccessType, EventStatus, ExtractionUpdate } from "../pipeline/types.js";

/**
 * The answer key (npm run answer-key): real pages labelled by hand with what the app should get
 * out of them, and profile/event pairs with the score range a person would expect. Grading is
 * pure so it is unit-tested; the runner in server/cli/answer-key.ts makes the live calls.
 */

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
/** Accepted answers for one field; null in the list means "the page states none". */
const accepted = <T extends z.ZodType>(value: T) => z.array(value.nullable()).min(1);

export const extractionLabelSchema = z.strictObject({
  /** File name under fixtures/answer-key/pages, without .json. */
  page: z.string().min(1),
  /** Why this page is in the key: the trap it tests. */
  note: z.string().min(1),
  status: z.array(z.enum(["ready", "closed", "rejected"])).min(1),
  /** Local calendar days in the event's own timezone. Omit a field the label doesn't judge. */
  start: accepted(day).optional(),
  end: accepted(day).optional(),
  deadline: accepted(day).optional(),
  access: accepted(z.enum(["open", "application", "invite"])).optional(),
  online: z.boolean().optional(),
  /** Accepted city names, matched case-insensitively against the extracted city. */
  city: accepted(z.string().min(1)).optional(),
});
export type ExtractionLabel = z.infer<typeof extractionLabelSchema>;

export const scoreLabelSchema = z.strictObject({
  profile: z.string().min(1),
  page: z.string().min(1),
  note: z.string().min(1),
  /** Inclusive 0–10 range, or "hidden" when the feed should not show it to this person. */
  expect: z.union([
    z.tuple([z.number().min(0).max(10), z.number().min(0).max(10)]),
    z.literal("hidden"),
  ]),
});
export type ScoreLabel = z.infer<typeof scoreLabelSchema>;

export const answerKeySchema = z.strictObject({
  reviewed: z.string().min(1),
  extraction: z.array(extractionLabelSchema).min(1),
  profiles: z.record(z.string(), z.unknown()),
  scores: z.array(scoreLabelSchema),
});
export type AnswerKey = z.infer<typeof answerKeySchema>;

/** What the pipeline produced for one page, reduced to what the key judges. */
export interface ExtractedFacts {
  status: EventStatus;
  start: string | null;
  end: string | null;
  deadline: string | null;
  access: AccessType | null;
  online: boolean;
  city: string | null;
  unverified: readonly string[];
}

/** The local calendar day of a UTC instant in `timeZone`, or null. */
export function localDay(iso: string | null, timeZone: string): string | null {
  if (iso === null) return null;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));
  return parts;
}

export function factsFrom(update: ExtractionUpdate, status: EventStatus): ExtractedFacts {
  return {
    status,
    start: localDay(update.startsAt, update.timezone),
    end: localDay(update.endsAt, update.timezone),
    deadline: localDay(update.applyDeadline, update.timezone),
    access: update.accessType,
    online: update.isOnline,
    city: update.city,
    unverified: update.unverifiedFields,
  };
}

/**
 * correct: an accepted answer. missed: the page states it, the app left it empty (shown as
 * unknown, not wrong). wrong: a value the label doesn't accept, which users would see as fact.
 */
export type Grade = "correct" | "missed" | "wrong";

export interface FieldResult {
  field: string;
  grade: Grade;
  got: string;
  want: string;
}

const show = (value: string | boolean | null): string => (value === null ? "none" : String(value));

function gradeOne(
  field: string,
  got: string | null,
  want: readonly (string | null)[],
  same: (a: string, b: string) => boolean = (a, b) => a === b,
): FieldResult {
  const ok = want.some((answer) =>
    answer === null || got === null ? answer === got : same(got, answer),
  );
  return {
    field,
    grade: ok ? "correct" : got === null ? "missed" : "wrong",
    got: show(got),
    want: want.map(show).join(" | "),
  };
}

const sameCity = (a: string, b: string): boolean => {
  const x = a.toLowerCase();
  const y = b.toLowerCase();
  return x.includes(y) || y.includes(x);
};

/** Grades every field the label judges. */
export function gradeExtraction(label: ExtractionLabel, facts: ExtractedFacts): FieldResult[] {
  const results = [gradeOne("status", facts.status, label.status)];
  if (label.start !== undefined) results.push(gradeOne("start", facts.start, label.start));
  if (label.end !== undefined) results.push(gradeOne("end", facts.end, label.end));
  if (label.deadline !== undefined) {
    results.push(gradeOne("deadline", facts.deadline, label.deadline));
  }
  if (label.access !== undefined) results.push(gradeOne("access", facts.access, label.access));
  if (label.online !== undefined) {
    const ok = facts.online === label.online;
    results.push({
      field: "online",
      grade: ok ? "correct" : "wrong",
      got: show(facts.online),
      want: show(label.online),
    });
  }
  if (label.city !== undefined) {
    results.push(gradeOne("city", facts.city, label.city, sameCity));
  }
  return results;
}

/** A score as the feed would show it, or "hidden" when the event isn't scored for the person. */
export type ScoreOutcome = number | "hidden";

export function gradeScore(label: ScoreLabel, got: ScoreOutcome): FieldResult {
  const want =
    label.expect === "hidden" ? "hidden" : `${String(label.expect[0])}–${String(label.expect[1])}`;
  let ok: boolean;
  if (label.expect === "hidden") ok = got === "hidden";
  else ok = got !== "hidden" && got >= label.expect[0] && got <= label.expect[1];
  return { field: "score", grade: ok ? "correct" : "wrong", got: String(got), want };
}

export interface Tally {
  correct: number;
  missed: number;
  wrong: number;
}

/** Per-field totals, in first-seen field order. */
export function tally(results: readonly FieldResult[]): Map<string, Tally> {
  const totals = new Map<string, Tally>();
  for (const result of results) {
    const row = totals.get(result.field) ?? { correct: 0, missed: 0, wrong: 0 };
    row[result.grade]++;
    totals.set(result.field, row);
  }
  return totals;
}
