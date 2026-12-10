/**
 * Whether an internship is a part-time or working-student role: about 20 hours a week during the
 * semester, usually for students already enrolled and living in that city (a German Werkstudent
 * contract needs a German university). Read from the title, summary and eligibility text.
 */
const PART_TIME =
  /\b(?:working[- ]students?|werkstudent\w*|student[- ]workers?|part[- ]time)\b|\b(?:[89]|1\d|2[0-5])(?:\s?[-–]\s?(?:1\d|2\d|30))?\s?(?:hrs?|hours?|h)\s?(?:per|a|\/)\s?week\b/i;

export function isPartTimeRole(
  type: string | undefined,
  texts: readonly (string | null | undefined)[],
): boolean {
  if (type !== "internship") return false;
  return texts.some((text) => text !== null && text !== undefined && PART_TIME.test(text));
}
