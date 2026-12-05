import type { EventType } from "./event-type.js";

export type LocationTier = "online" | "local" | "country" | "abroad";
export type AccessType = "open" | "application" | "invite";

/** Calendar date without a time, as "YYYY-MM-DD". */
export type IsoDate = string;

/** One item as a source adapter reports it, before normalization. */
export interface SourceItem {
  source: string;
  sourceId: string;
  url: string;
  title: string;
  organiser: string | null;
  type: EventType;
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
  /** Neutral 1–2 sentence description, ≤ 240 chars. */
  summary: string | null;
}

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
};

/**
 * pending_extraction → ready (shown to users) | closed (ended or deadline passed) | rejected (not a
 * tech event) | extraction_failed (the LLM kept failing on this page, or the page is gone).
 */
export type EventStatus =
  "pending_extraction" | "ready" | "closed" | "rejected" | "extraction_failed";

export type EventOrigin = "scout" | "link";

export interface StoredEvent extends ScoutedEvent, EventDetails {
  id: number;
  status: EventStatus;
  origin: EventOrigin;
  addedBy: string | null;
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
