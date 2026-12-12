import type { City } from "../shared/cities.ts";
import type { FeedEvent } from "../shared/api.ts";

/** How many nearby events the "Near you" row lifts to the top of For you. */
export const NEAR_YOU_COUNT = 3;
/** A nearby pick below this many tickets (two rows on a laptop) counts as buried. */
export const BURIED_AFTER = 6;

/**
 * The best nearby events (6+), lifted above the rest of For you when online or travel events
 * would otherwise bury them: there are hundreds of online programmes and a handful of events in
 * any one city. Empty when the person didn't pick In person, has no home city, filtered to one
 * format, while a just-added event is pinned to the top, or when every pick already sits in the
 * first six tickets (the row would only repeat them).
 */
export function nearYouPicks(
  featured: readonly FeedEvent[],
  options: {
    home: City | undefined;
    wantsNearby: boolean;
    formatFilter: string | null;
    minScore: number;
    pinnedId: number | null;
  },
): FeedEvent[] {
  const { home } = options;
  if (home === undefined || !options.wantsNearby || options.formatFilter !== null) return [];
  const nearby = (event: FeedEvent) =>
    home.countrywide === true ? event.tier === "country" : event.tier === "local";
  const picks = featured
    .filter((event) => nearby(event) && event.score >= options.minScore && !event.addedByMe)
    .slice(0, NEAR_YOU_COUNT);
  // A just-added (pinned) event keeps the top spot: no row above it.
  if (options.pinnedId !== null && featured.some((event) => event.id === options.pinnedId)) {
    return [];
  }
  // Only when one is buried: picks all within the first two rows (six tickets) need no row.
  const opening = featured.slice(0, BURIED_AFTER);
  return picks.every((pick) => opening.includes(pick)) ? [] : picks;
}
