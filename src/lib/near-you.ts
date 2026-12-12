import type { City } from "../shared/cities.ts";
import type { FeedEvent } from "../shared/api.ts";

/** How many nearby events the "Near you" row lifts to the top of For you. */
export const NEAR_YOU_COUNT = 3;

/**
 * The best nearby events (6+), lifted above the rest of For you when online or travel events
 * would otherwise bury them: there are hundreds of online programmes and a handful of events in
 * any one city. Empty when the person didn't pick In person, has no home city, filtered to one
 * format, while a just-added event is pinned to the top, or when a nearby event already sits
 * among the first three (the row would only split it).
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
  // Only when they're buried: any nearby event already among the first three needs no row.
  return featured.slice(0, NEAR_YOU_COUNT).some(nearby) ? [] : picks;
}
