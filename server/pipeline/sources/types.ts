import type { SourceItem, RegistrationUpdate } from "../types.js";

export interface SourceResult {
  items: SourceItem[];
  registrations?: RegistrationUpdate[];
  /** Non-fatal problems, e.g. one malformed item. A thrown error means the whole source failed. */
  warnings: string[];
  /**
   * The ids of everything the source lists, set only when the whole listing was read. An upcoming
   * event missing from it was removed by its organiser.
   */
  listedIds?: string[];
}

/** A source adapter. Adding a source = one file implementing this plus a recorded fixture test. */
export interface Source {
  readonly name: string;
  /** Default "daily"; "weekly" sources skip live runs when fetched < 6 days ago. */
  readonly cadence?: "daily" | "weekly";
  /** Broad all-field feed: posts must name a tech topic (keywords.topics) before they're read. */
  readonly topicFilter?: boolean;
  fetch(): Promise<SourceResult>;
}
