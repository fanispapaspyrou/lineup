/**
 * Whether an internship is a part-time or working-student role: about 20 hours a week during the
 * semester, usually for students already enrolled and living in that city (a German Werkstudent
 * contract needs a German university). Read from the title and summary only: eligibility text
 * describes the applicant ("full-time or part-time students"), not the role.
 */
const ROLE =
  /\b(?:working[- ]students?|werkstudent\w*|student[- ]workers?|studentische[rn]? hilfskraft|part[- ]?time|teilzeit)\b|μερικ\S* απασχόλησ\S*/giu;
/** "Full-time or part-time", "not a part-time role": the role isn't (only) part-time. */
const NOT_ROLE_BEFORE = /(?:full[- ]?time|vollzeit)\s*(?:or|\/|oder)\s*$|\bnot\s+(?:a\s+)?$/i;
const NOT_ROLE_AFTER = /^\s*(?:or|\/|oder)\s*(?:full[- ]?time|vollzeit)|^\s+students?\b/i;
/** 8–25 hours a week as the working week (a range may run up to 25). */
const HOURS =
  /\b(?:[89]|1\d|2[0-5])(?:\s?[-–]\s?(?:1\d|2[0-5]))?\s?(?:hrs?|hours?|h|std\.?|stunden)\s?(?:(?:per|a|\/|pro)\s?(?:week|woche)|weekly|wöchentlich)\b/giu;
/** Hours of something else: "10 hours a week of mentoring", "mentoring 8 hours per week". */
const OTHER_HOURS = /\b(?:mentor\w*|training|coaching|learning|courses?|study|classes)\b/i;

function partTimeIn(text: string): boolean {
  for (const match of text.matchAll(ROLE)) {
    const before = text.slice(0, match.index);
    const after = text.slice(match.index + match[0].length);
    if (!NOT_ROLE_BEFORE.test(before) && !NOT_ROLE_AFTER.test(after)) return true;
  }
  for (const match of text.matchAll(HOURS)) {
    const around = text.slice(Math.max(0, match.index - 25), match.index + match[0].length + 20);
    if (!OTHER_HOURS.test(around)) return true;
  }
  return false;
}

export function isPartTimeRole(
  type: string | undefined,
  texts: readonly (string | null | undefined)[],
): boolean {
  if (type !== "internship") return false;
  return texts.some((text) => text !== null && text !== undefined && partTimeIn(text));
}
