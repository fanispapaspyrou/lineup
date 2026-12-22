import type { Stage } from "../../src/shared/profile.js";
import { foldText } from "./normalize.js";

/**
 * Deterministically derives structured age bounds and stage restrictions from a verified
 * `eligibility` string (e.g. "Aged 15 to 25, based anywhere in Europe" or "High school students
 * only"). Used to pre-filter obvious mismatches for $0.00 before paid Haiku scoring.
 *
 * Conservative by design:
 * - Every age rule requires explicit age wording or an unambiguous `18+` / `under 25` phrasing
 *   (so "Up to 20 spots", "At least 60 ECTS credits", and "30+ countries" never match).
 * - Never populates `audience` when the text also welcomes everyone, professionals (other than
 *   "young professionals"), founders, developers, or unqualified "students".
 */

export interface ParsedEligibility {
  minAge: number | null;
  maxAge: number | null;
  audience: Stage[];
}

const MIN_VALID_AGE = 10;
const MAX_VALID_AGE = 100;

function validAge(n: number): number | null {
  return Number.isInteger(n) && n >= MIN_VALID_AGE && n <= MAX_VALID_AGE ? n : null;
}

/** Matches broad audiences that should never be excluded by stage (note: excludes "young professionals"). */
const BROAD_AUDIENCE =
  /(?:^|[^\p{L}\p{N}])(anyone|everyone|all ages|open to all|(?<!young )professionals|developers|engineers|builders|founders|entrepreneurs|working|anyone interested)(?:$|[^\p{L}\p{N}])/u;

/** Specific student/stage words (tested on accent-folded lowercase text). */
const STAGE_PATTERNS: { stage: Stage; pattern: RegExp }[] = [
  {
    stage: "high_school",
    pattern:
      /(?:^|[^\p{L}\p{N}])(high[\s-]?school|secondary[\s-]?school|pre-university|λυκει\p{L}*|μαθητ\p{L}*)(?:$|[^\p{L}\p{N}])/u,
  },
  {
    stage: "undergrad",
    pattern:
      /(?:^|[^\p{L}\p{N}])(under ?grad(?:uate)?s?|bachelor(?:'?s)?|b\s?sc|προπτυχιακ\p{L}*)(?:$|[^\p{L}\p{N}])/u,
  },
  {
    stage: "grad",
    pattern:
      /(?:^|[^\p{L}\p{N}])(master(?:'?s)?|m\s?sc|ph\s*d|doctoral|post ?grad(?:uate)?s?|(?<!under )(?<!post )graduate students?|(?:undergraduate|undergrad)s?(?: students?)?(?: and| or| to)? (?:first year )?grad(?:uate)?s?|μεταπτυχιακ\p{L}*|διδακτορικ\p{L}*)(?:$|[^\p{L}\p{N}])/u,
  },
  {
    stage: "early_career",
    pattern:
      /(?:^|[^\p{L}\p{N}])(early[\s-]?career|recent graduates?|young professionals?)(?:$|[^\p{L}\p{N}])/u,
  },
];

/**
 * Greek age ranges in folded text: "ηλικιας 6 εως 13 ετων", "παιδια 9 13 ετων" (from "Παιδιά 9–13
 * ετών"). "ετών" alone also counts years of experience ("εμπειρια 3 15 ετων"), so an age word
 * (ηλικία, παιδιά, μαθητές) must come first.
 */
const GREEK_AGE_RANGE =
  /(?:^|\s)ηλικ\p{L}*\s(\d{1,2})\s(?:εως\s|και\s)?(\d{2})(?:\s|$)|(?:^|\s)(?:παιδ|μαθητ)\p{L}*\s(?:\p{L}+\s){0,2}?(\d{1,2})\s(?:εως\s)?(\d{2})\sετων(?:\s|$)/u;

/**
 * Detects generic unqualified "students" (e.g. "Open to students and recent graduates") when no
 * specific student tier (high school / undergrad / master / phd) was matched, so we never drop
 * undergrads/grads by matching only `early_career`.
 */
const GENERIC_STUDENT = /(?:^|[^\p{L}\p{N}])(students?|φοιτητ\p{L}*)(?:$|[^\p{L}\p{N}])/u;

/**
 * Students of a university or college, at no particular level: "College students only", "students of
 * a recognised university", "high school or college". Never a campus that only hosts the event, or
 * university staff.
 */
const HIGHER_EDUCATION =
  /(?:^|\s)(?:(?:university|college|higher education)(?: (?:and|or) (?:university|college|high school))? students?|(?<!high school )(?<!secondary school )students? (?:of|at|in|from|enrolled (?:at|in)) (?:\p{L}+ ){0,3}(?:university|universities|college|colleges)|high school(?: students?)?(?: and| or| to)? (?:university|college)|(?:university|college)(?: and| or)? high school)(?:\s|$)/u;
/** "Bachelor's degree or above", "undergraduates and higher". */
const OR_ABOVE = /(?:^|\s)(?:or|and) (?:above|higher)(?:\s|$)/u;
/** "Above legal age of majority in country of residence": 18 almost everywhere. */
const LEGAL_AGE =
  /\b(?:above|over|of|reached|attained)\s+(?:the\s+)?(?:legal\s+age|age\s+of\s+(?:legal\s+)?majority)\b/i;
/** Minors may come with someone's permission, or the sentence is about those not of age. */
const MINORS_WELCOME =
  /\b(?:not|or\s+have|guardians?|parent(?:s|al)?|consent|permission|minors?)\b/i;
const AGE_OF_MAJORITY = 18;
/** "Grades 5-8", "grades 6–8 and 9–12". */
const SCHOOL_GRADES =
  /\bgrades?\s*\d{1,2}\s*(?:to|[-–—])\s*\d{1,2}(?:\s*(?:,|and|&|or)\s*\d{1,2}\s*(?:to|[-–—])\s*\d{1,2})*\b/gi;
/** The grades are who they teach or bring, not who takes part. */
const FOR_ADULTS = /\b(?:teachers?|educators?|parents?|mentors?|instructors?)\b/i;

/** Parses verified eligibility text into optional age bounds and exclusive stage list. */
export function parseEligibility(eligibility: string | null): ParsedEligibility {
  if (eligibility === null || eligibility.trim() === "") {
    return { minAge: null, maxAge: null, audience: [] };
  }
  const text = eligibility.trim();
  const folded = foldText(text);

  let minAge: number | null = null;
  let maxAge: number | null = null;

  // Explicit age range: "ages 15-25", "aged 15 to 25", "age 18–24", "15–25 years old", and
  // children's ranges ("kids aged 6 to 13", Greek "ηλικίας 6 έως 13 ετών"): a lower bound under
  // MIN_VALID_AGE isn't kept, but the upper bound hides the event from anyone older.
  const rangeMatch =
    /\b(?:ages?|aged|age range)\s*(\d{1,2})\s*(?:to|and|[-–—])\s*(\d{2})\b|\b(\d{1,2})\s*[-–—]\s*(\d{2})\s*(?:years?\s*old|y\.?o\.?)\b/i.exec(
      text,
    ) ?? GREEK_AGE_RANGE.exec(folded);
  if (rangeMatch !== null) {
    const lowNumber = Number(rangeMatch[1] ?? rangeMatch[3]);
    const high = validAge(Number(rangeMatch[2] ?? rangeMatch[4]));
    if (high !== null && lowNumber <= high) {
      minAge = validAge(lowNumber);
      maxAge = high;
    }
  } else {
    // Lower bound with explicit age context or unambiguous `18+` (never `30+ countries` or `60 ECTS`).
    const minMatch =
      /\b(?:ages?|aged|students?)\s+(\d{2})\s*\+|\b(\d{2})\s*\+(?=\s*(?:$|[,.;:()\-–—]|only\b|years?\s*old\b|y\.?o\.?\b|and\b|or\b|in\b|from\b))|\bminimum\s+age(?:\s+of)?\s*(\d{2})\b|\bat\s+least\s*(\d{2})\s*(?:years?\s*old|y\.?o\.?)\b|\b(?:aged?\s+over|older\s+than)\s*(\d{2})\b|\b(\d{2})\s*(?:years?\s*old\s*)?(?:and|or)\s+older\b|\b(?:ages?|aged|be|students?)\s+(\d{2})\s*(?:years?\s*old\s*)?(?:and|or)\s+(?:over|above)\b|\b(\d{2})\s*years?\s*old\s*(?:and|or)\s+(?:over|above)\b/i.exec(
        text,
      );
    if (minMatch !== null) {
      const parsed = validAge(
        Number(
          minMatch[1] ??
            minMatch[2] ??
            minMatch[3] ??
            minMatch[4] ??
            minMatch[5] ??
            minMatch[6] ??
            minMatch[7] ??
            minMatch[8],
        ),
      );
      if (parsed !== null) minAge = parsed;
    }
    // Upper bound with explicit age context (never `up to 20 spots` or `max 30 participants`).
    const maxMatch =
      /\bmax(?:imum)?\s+age(?:\s+of)?\s*(\d{2})\b|\b(?:aged?\s+)?under\s*(\d{2})(?=\s*(?:$|[,.;:()\-–—]|years?\s*(?:old|of\s+age)\b|y\.?o\.?\b|only\b))|\b(?:aged?\s+)?(?:up\s+to|max(?:imum)?(?:\s+of)?|<=|≤)\s*(\d{2})\s*(?:years?\s*old|y\.?o\.?)\b|\byounger\s+than\s*(\d{2})\b|\b(\d{2})\s*(?:years?\s*old\s*)?(?:and\s+under|or\s+younger)\b/i.exec(
        text,
      );
    if (maxMatch !== null) {
      const parsed = validAge(
        Number(maxMatch[1] ?? maxMatch[2] ?? maxMatch[3] ?? maxMatch[4] ?? maxMatch[5]),
      );
      if (parsed !== null) {
        // "under 25" / "younger than 25" is strictly < 25 (max 24); "up to 25" / "max age 25" is inclusive.
        const strict = /\b(?:under|younger\s+than)\s*\d{2}\b/i.test(maxMatch[0]);
        maxAge = strict ? validAge(parsed - 1) : parsed;
      }
    }
    if (minAge !== null && maxAge !== null && minAge > maxAge) {
      minAge = null;
      maxAge = null;
    }
  }

  // Children's grades ("Grades 5-8"): everyone the app asks for is older.
  const topGrade = FOR_ADULTS.test(text)
    ? 0
    : Math.max(0, ...(text.match(SCHOOL_GRADES)?.join(" ").match(/\d+/g) ?? []).map(Number));
  if (maxAge === null && topGrade >= 1 && topGrade <= 8) {
    // The database takes only 10–100, lowest first. A higher "18+" beside them is for helpers.
    maxAge = Math.max(MIN_VALID_AGE, topGrade + 6);
    if (minAge !== null && minAge > maxAge) minAge = null;
  }

  // Only restrict `audience` when the eligibility line names specific stages without also welcoming
  // everyone/professionals/founders/builders or unqualified "students".
  const audience: Stage[] = [];
  if (!BROAD_AUDIENCE.test(folded)) {
    for (const { stage, pattern } of STAGE_PATTERNS) {
      if (pattern.test(folded)) audience.push(stage);
    }
    const add = (...stages: Stage[]): void => {
      for (const stage of stages) if (!audience.includes(stage)) audience.push(stage);
    };
    const named = (stage: Stage): boolean => audience.includes(stage);
    // "College students" and "high school or university" name no level: both kinds are welcome.
    if (HIGHER_EDUCATION.test(folded) && !named("undergrad") && !named("grad"))
      add("undergrad", "grad");
    if (named("undergrad") && OR_ABOVE.test(folded)) add("grad");
    // "From high school to Master level" includes the years between.
    if (named("high_school") && named("grad")) add("undergrad");
    if (audience.length === 0 && topGrade >= 9 && topGrade <= 12) add("high_school");
    const hasSpecificStudentStage = audience.some(
      (stage) => stage === "high_school" || stage === "undergrad" || stage === "grad",
    );
    // "Open to students and recent graduates" names generic "students" alongside early_career:
    // keep audience open rather than hiding it from undergrad/grad students.
    if (!hasSpecificStudentStage && GENERIC_STUDENT.test(folded)) {
      audience.length = 0;
    }
  }

  // Organisers often tick "legal age" along with "high school students": leave that to scoring.
  if (
    minAge === null &&
    maxAge === null &&
    LEGAL_AGE.test(text) &&
    !MINORS_WELCOME.test(text) &&
    !STAGE_PATTERNS.some(({ stage, pattern }) => stage === "high_school" && pattern.test(folded))
  ) {
    minAge = AGE_OF_MAJORITY;
  }

  return { minAge, maxAge, audience };
}
