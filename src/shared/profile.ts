import { z } from "zod";

/**
 * The onboarding / settings form (SPEC "Auth + onboarding"). Shared by the SPA and the server, so
 * it imports nothing but zod. The server also checks `cityId` against the curated cities.
 * Bounds match the `profiles` CHECK constraints.
 */
export const FORMATS = ["local", "online", "travel"] as const;
export type Format = (typeof FORMATS)[number];

export const STAGES = ["high_school", "undergrad", "grad", "early_career"] as const;
export type Stage = (typeof STAGES)[number];

export const OPPORTUNITY_TYPES = [
  "hackathon",
  "conference",
  "competition",
  "meetup",
  "workshop",
  "fellowship",
  "summer_school",
  "scholarship",
  "internship",
  "erasmus",
] as const;
export type OpportunityType = (typeof OPPORTUNITY_TYPES)[number];

export const DIGEST_FREQUENCIES = ["off", "daily", "weekly"] as const;
export type DigestFrequency = (typeof DIGEST_FREQUENCIES)[number];

export const MAX_GOALS_CHARS = 280;
export const MAX_INTERESTS = 20;
// 20 × 28 chars + commas stays under the database's 600-char bound on the joined list.
export const MAX_INTEREST_CHARS = 28;
export const MIN_AGE = 13;
export const MAX_AGE = 100;

export const profileInputSchema = z.strictObject({
  displayName: z.string().trim().min(1).max(80),
  /** Optional age (13–100) used to check age-limited event eligibility. */
  age: z
    .number()
    .int("Enter a whole number")
    .min(MIN_AGE, `Enter an age between ${String(MIN_AGE)} and ${String(MAX_AGE)}`)
    .max(MAX_AGE, `Enter an age between ${String(MIN_AGE)} and ${String(MAX_AGE)}`)
    .nullable()
    .default(null),
  /** Curated city id, or null for "Other / anywhere". */
  cityId: z.string().min(1).max(40).nullable(),
  /** Optional education/career stage used for free eligibility pre-filtering. */
  stage: z.enum(STAGES).nullable().default(null),
  /** Opportunity types this user wants to see (defaults to all types). */
  opportunityTypes: z
    .array(z.enum(OPPORTUNITY_TYPES))
    .min(1, "Pick at least one")
    .transform((types) => [...new Set(types)])
    .default([...OPPORTUNITY_TYPES]),
  formats: z
    .array(z.enum(FORMATS))
    .min(1)
    .transform((formats) => [...new Set(formats)]),
  interests: z
    .array(z.string().trim().min(1).max(MAX_INTEREST_CHARS))
    .min(1)
    .max(MAX_INTERESTS)
    .transform((interests) => [...new Set(interests.map((interest) => interest.toLowerCase()))]),
  goals: z.string().trim().max(MAX_GOALS_CHARS),
  /** https only (the database rejects anything else). Empty means none. */
  socialUrl: z
    .string()
    .trim()
    .max(300)
    .refine((url) => url === "" || /^https:\/\/[^\s<>"']+$/.test(url), "Use an https:// link")
    .transform((url) => (url === "" ? null : url))
    .nullable(),
  showGoing: z.boolean(),
  digestFrequency: z.enum(DIGEST_FREQUENCIES),
});

export type ProfileInput = z.output<typeof profileInputSchema>;

export interface Profile extends ProfileInput {
  id: string;
  /** Hash of the fields scoring reads; scores made for another hash are stale. */
  profileHash: string;
  onboardedAt: string;
}

/** Suggested interest chips on the onboarding screen (free text is allowed too). */
export const INTEREST_SUGGESTIONS = [
  "ai",
  "machine learning",
  "robotics",
  "startups",
  "web",
  "mobile",
  "security",
  "data",
  "cloud",
  "design",
  "product",
  "hardware",
  "web3",
  "devtools",
] as const;
