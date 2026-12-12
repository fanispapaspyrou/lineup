import type { CalendarSchedule } from "./calendar.js";
import type { Stage } from "../../src/shared/profile.js";
import type { EventType } from "./event-type.js";

export type LocationTier = "online" | "local" | "country" | "abroad";
export type AccessType = "open" | "application" | "invite";

/** Calendar date without a time, as "YYYY-MM-DD". */
export type IsoDate = string;

export type Registration = "open" | "sold-out" | "waitlist" | "cancelled";
export interface RegistrationUpdate {
  source: string;
  sourceId: string;
  registration: Registration | "confirmed";
  canonicalUrl?: string;
}

/** One item as a source adapter reports it, before normalization. */
export interface SourceItem {
  source: string;
  sourceId: string;
  url: string;
  title: string;
  organiser: string | null;
  type: EventType;
  /** Original calendar instants, when the listing has unambiguous clock times. */
  schedule?: CalendarSchedule;
  /** Date-only start/end as listed by the source (null when it could not be parsed). */
  startDate: IsoDate | null;
  endDate: IsoDate | null;
  locationText: string;
  isOnline: boolean;
  accessType: AccessType | null;
  registerUrl: string | null;
  prizes: string | null;
  tags: string[];
  /** Fields the source could not state reliably; shown as "⚠️ unverified" in alerts. */
  unverifiedFields: string[];
  /**
   * The source's own data about the event as plain text (Devpost's API listing). Extraction falls
   * back to it, as weaker evidence, when the event page blocks us (401/403).
   */
  listingText?: string;
  /** The curated city whose scouting found it (luma-nearby, city feeds); its zone reads dates. */
  scoutedCityId?: string;
  /** The event's IANA zone when the source states it (Luma); its dates are local to this zone. */
  timezone?: string;
}

/** An item after normalization: canonical URL, dedupe hash, UTC times. */
export interface ScoutedEvent {
  registration?: Registration;
  source: string;
  sourceId: string;
  canonicalUrl: string;
  /** Null when the start date is unknown (too weak to dedupe on). */
  dedupeHash: string | null;
  title: string;
  organiser: string | null;
  type: EventType;
  /** UTC ISO strings; interpret together with `timezone`. */
  startsAt: string | null;
  endsAt: string | null;
  timezone: string;
  locationText: string;
  isOnline: boolean;
  /** See SourceItem.scoutedCityId. */
  scoutedCityId: string | null;
  accessType: AccessType | null;
  registerUrl: string | null;
  prizes: string | null;
  tags: string[];
  unverifiedFields: string[];
  /** See SourceItem.listingText. */
  listingText?: string;
}

/**
 * Fields only the page extraction can fill. Each is null when the page doesn't state it or the
 * statement couldn't be verified (then the field name is in `unverifiedFields`).
 */
export interface EventDetails {
  city: string | null;
  country: string | null;
  registerSteps: string | null;
  /** UTC ISO strings, shown in the event's `timezone`. */
  applyDeadline: string | null;
  resultsDate: string | null;
  cost: string | null;
  travelSupport: string | null;
  eligibility: string | null;
  /** What it is, who it's for, what you get, what it takes; ≤ MAX_SUMMARY_CHARS. */
  summary: string | null;
  /** Solo, in teams, or either. */
  participation: Participation | null;
  skillLevel: SkillLevel | null;
  /** How selective it is, as the page states it ("200 of 2,000 applicants accepted"). */
  selectivity: string | null;
  /** Expected number of participants or attendees. */
  expectedSize: number | null;
  /** What taking part gets you beyond prizes (interviews, accelerator, investor access, mentoring). */
  perks: string | null;
  /** Event-level payoff rating (0–3), judged once at extraction; null until re-extracted. */
  payoff: number | null;
  /** Event-level hands-on rating (0–2), judged once at extraction; null until re-extracted. */
  handsOn: number | null;
  /** Verified age bounds parsed from eligibility, used for free pre-filtering before LLM scoring. */
  minAge: number | null;
  maxAge: number | null;
  /** Exclusive target stages parsed from eligibility; empty means open to every stage. */
  audience: Stage[];
}

export const PARTICIPATIONS = ["solo", "team", "either"] as const;
export type Participation = (typeof PARTICIPATIONS)[number];
export const SKILL_LEVELS = ["beginner", "intermediate", "advanced", "all"] as const;
export type SkillLevel = (typeof SKILL_LEVELS)[number];

export const NO_DETAILS: EventDetails = {
  city: null,
  country: null,
  registerSteps: null,
  applyDeadline: null,
  resultsDate: null,
  cost: null,
  travelSupport: null,
  eligibility: null,
  summary: null,
  participation: null,
  skillLevel: null,
  selectivity: null,
  expectedSize: null,
  perks: null,
  payoff: null,
  handsOn: null,
  minAge: null,
  maxAge: null,
  audience: [],
};

/**
 * pending_extraction → ready (shown to users) | closed (ended or deadline passed) | rejected (not a
 * tech event) | extraction_failed (the LLM kept failing on this page, or the page is gone).
 * ready → duplicate: another listing of the same event with more details is kept instead.
 */
export type EventStatus =
  "pending_extraction" | "ready" | "closed" | "rejected" | "extraction_failed" | "duplicate";

export type EventOrigin = "scout" | "link";

export interface StoredEvent extends ScoutedEvent, EventDetails {
  id: number;
  status: EventStatus;
  origin: EventOrigin;
  addedBy: string | null;
  /** When an extraction that rates payoff/hands-on last ran; absent = never (pipeline only). */
  ratedAt?: string;
}

/** What the extraction stage writes back onto an event. */
export type ExtractionUpdate = Pick<
  ScoutedEvent,
  | "organiser"
  | "startsAt"
  | "endsAt"
  | "timezone"
  | "locationText"
  | "isOnline"
  | "accessType"
  | "registerUrl"
  | "prizes"
  | "tags"
  | "unverifiedFields"
> &
  EventDetails;
