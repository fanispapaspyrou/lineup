/** Feed filters, their URL form and labels (shared by the feed page and its components). */

export type FeedView = "all" | "saved" | "going" | "dismissed";
export type FeedFormat = "online" | "local" | "travel";

export interface FeedQuery {
  view: FeedView;
  topOnly: boolean;
  closingSoon: boolean;
  /** Types to show; empty shows every type. Several can be on at once. */
  types: readonly string[];
  format: FeedFormat | null;
}

export const VIEWS: { value: FeedView; label: string }[] = [
  { value: "all", label: "For you" },
  { value: "saved", label: "Saved" },
  { value: "going", label: "Going" },
  { value: "dismissed", label: "Dismissed" },
];

export const FORMATS: { value: FeedFormat; label: string }[] = [
  { value: "online", label: "Online" },
  { value: "local", label: "Nearby" },
  { value: "travel", label: "Travel" },
];

export const TYPE_LABEL: Record<string, string> = {
  hackathon: "Hackathon",
  conference: "Conference",
  competition: "Competition",
  meetup: "Meetup",
  workshop: "Workshop",
  fellowship: "Fellowship",
  summer_school: "Summer school",
  scholarship: "Scholarship",
  internship: "Internship",
  erasmus: "Erasmus",
  other: "Opportunity",
};

/** Filter chips, in order ("other" is not offered as a filter). */
export const FILTER_TYPES = [
  "hackathon",
  "fellowship",
  "summer_school",
  "scholarship",
  "internship",
  "erasmus",
  "competition",
  "conference",
  "meetup",
  "workshop",
];

export function hasRefinements(query: FeedQuery): boolean {
  return query.topOnly || query.closingSoon || query.types.length > 0 || query.format !== null;
}

const VIEW_VALUES = new Set<string>(VIEWS.map((view) => view.value));
const FORMAT_VALUES = new Set<string>(FORMATS.map((format) => format.value));

/** Filters live in the URL, so a refresh or a shared link keeps them. */
export function queryFromParams(params: URLSearchParams): FeedQuery {
  const view = params.get("view") ?? "all";
  const format = params.get("format");
  const types = (params.get("type") ?? "").split(",").filter((type) => /^[a-z_]{1,30}$/.test(type));
  return {
    view: VIEW_VALUES.has(view) ? (view as FeedView) : "all",
    topOnly: params.get("min") === "8",
    closingSoon: params.get("closing") === "1",
    types: [...new Set(types)].slice(0, 20),
    format: format !== null && FORMAT_VALUES.has(format) ? (format as FeedFormat) : null,
  };
}

/** The same params the URL and GET /api/feed use. */
export function paramsFromQuery(query: FeedQuery): URLSearchParams {
  const params = new URLSearchParams();
  if (query.view !== "all") params.set("view", query.view);
  if (query.topOnly) params.set("min", "8");
  if (query.closingSoon) params.set("closing", "1");
  if (query.types.length > 0) params.set("type", query.types.join(","));
  if (query.format !== null) params.set("format", query.format);
  return params;
}
