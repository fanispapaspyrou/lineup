import { readFile } from "node:fs/promises";
import { z } from "zod";
import { parseEligibility } from "../pipeline/eligibility.js";
import { eventTypeSchema } from "../pipeline/event-type.js";
import {
  PARTICIPATIONS,
  SKILL_LEVELS,
  type EventDetails,
  type ScoutedEvent,
} from "../pipeline/types.js";
import type { Store } from "./store.js";

const nullableText = z.string().nullable();
const isoOrNull = z.iso.datetime().nullable();

const seedSchema = z.array(
  z.strictObject({
    /** The acceptance test's letter (SPEC "End-to-end acceptance test"): a–f. */
    key: z.string().min(1),
    status: z.enum(["ready", "closed"]),
    event: z.strictObject({
      source: z.string(),
      sourceId: z.string(),
      canonicalUrl: z.url(),
      dedupeHash: nullableText,
      title: z.string(),
      organiser: nullableText,
      type: eventTypeSchema,
      startsAt: isoOrNull,
      endsAt: isoOrNull,
      timezone: z.string(),
      locationText: z.string(),
      isOnline: z.boolean(),
      scoutedCityId: nullableText,
      accessType: z.enum(["open", "application", "invite"]).nullable(),
      registerUrl: nullableText,
      prizes: nullableText,
      tags: z.array(z.string()),
      unverifiedFields: z.array(z.string()),
    }),
    details: z.strictObject({
      city: nullableText,
      country: nullableText,
      registerSteps: nullableText,
      applyDeadline: isoOrNull,
      resultsDate: isoOrNull,
      cost: nullableText,
      travelSupport: nullableText,
      eligibility: nullableText,
      summary: nullableText,
      participation: z.enum(PARTICIPATIONS).nullable().default(null),
      skillLevel: z.enum(SKILL_LEVELS).nullable().default(null),
      selectivity: nullableText.default(null),
      expectedSize: z.number().int().positive().nullable().default(null),
      perks: nullableText.default(null),
      payoff: z.number().int().min(0).max(3).nullable().default(null),
      handsOn: z.number().int().min(0).max(2).nullable().default(null),
    }),
  }),
);

export type SeedEvent = z.infer<typeof seedSchema>[number];

export const SEED_EVENTS_PATH = "fixtures/seed/events.json";

export async function loadSeedEvents(path = SEED_EVENTS_PATH): Promise<SeedEvent[]> {
  return seedSchema.parse(JSON.parse(await readFile(path, "utf8")));
}

/**
 * Inserts the seed events as already-extracted events (no LLM call). Events already stored (same
 * URL) are left as they are. Returns the letter → id map of the events it inserted.
 */
export async function seedEvents(
  store: Store,
  seeds: readonly SeedEvent[],
  now: Date,
): Promise<Map<string, number>> {
  const ids = new Map<string, number>();
  for (const seed of seeds) {
    const event: ScoutedEvent = seed.event;
    const details: EventDetails = {
      ...seed.details,
      ...parseEligibility(seed.details.eligibility),
    };
    const id = await store.insertIfNew(event, now);
    if (id === null) continue;
    await store.applyExtraction(
      id,
      {
        ...details,
        organiser: event.organiser,
        startsAt: event.startsAt,
        endsAt: event.endsAt,
        timezone: event.timezone,
        locationText: event.locationText,
        isOnline: event.isOnline,
        accessType: event.accessType,
        registerUrl: event.registerUrl,
        prizes: event.prizes,
        tags: event.tags,
        unverifiedFields: event.unverifiedFields,
      },
      seed.status,
      now,
    );
    ids.set(seed.key, id);
  }
  return ids;
}
