import type { SourceItem, RegistrationUpdate } from "../types.js";

export interface SourceResult {
  items: SourceItem[];
  registrations?: RegistrationUpdate[];
  /** Non-fatal problems, e.g. one malformed item. A thrown error means the whole source failed. */
  warnings: string[];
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
