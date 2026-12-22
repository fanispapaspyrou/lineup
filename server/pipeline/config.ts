import { readFile } from "node:fs/promises";
import { parse, YAMLError } from "yaml";
import { z } from "zod";
import type { GlobalSourceSummary } from "../../src/shared/api.js";
import { cityById } from "../../src/shared/cities.js";
import { eventTypeSchema } from "./event-type.js";
import { feedName } from "./sources/feed.js";

function isValidRegExp(pattern: string): boolean {
  try {
    new RegExp(pattern);
    return true;
  } catch {
    return false;
  }
}

export { eventTypeSchema, type EventType } from "./event-type.js";

/** A curated city id (src/shared/cities.ts). */
const cityId = z.string().refine((id) => cityById(id) !== undefined, "unknown city id");

export const cadenceSchema = z.enum(["daily", "weekly"]).default("daily");
export type SourceCadence = z.infer<typeof cadenceSchema>;

/**
 * Feed sources (Luma, RSS, ICS): their URL, a name (logs use it, never the URL, which may hold a
 * secret token), the type for items whose title names none, and optionally the curated city the
 * feed is about (its zone reads date-only listings; without one they are read in UTC).
 */
const feedOptions = {
  url: z.url(),
  name: z.string().trim().min(1),
  type: eventTypeSchema.optional(),
  city: cityId.optional(),
  cadence: cadenceSchema,
  /**
   * For broad feeds that list opportunities in every field: a post is read (a paid call) only if
   * its title, categories or text name one of `keywords.topics`. Free, before extraction.
   */
  topicFilter: z.boolean().optional(),
};

/**
 * Global scout configuration (config/sources.yaml). Ingestion runs once for everyone, so there is
 * no personal profile here: per-user fit is decided at scoring time.
 */
export const scoutConfigSchema = z.strictObject({
  keywords: z.strictObject({
    include: z.array(z.string()).default([]),
    athens: z.array(z.string()).optional(),
    exclude: z.array(z.string()).default([]),
    /** Tech topics (no opportunity types): what a `topicFilter` feed's post must mention. */
    topics: z.array(z.string()).default([]),
  }),
  eventTypes: z.array(eventTypeSchema).min(1),
  dateWindowDays: z.number().int().positive().default(180),
  limits: z
    .strictObject({
      maxLlmCallsPerRun: z.number().int().positive().default(150),
      /** Sonnet re-checks of weak critical fields (dates, access, deadline) per run. */
      maxEscalationsPerRun: z.number().int().nonnegative().default(10),
      /** Firecrawl pages (blocked pages, `render: true` listings); the free plan has 1,000 a month. */
      maxFirecrawlPagesPerMonth: z.number().int().nonnegative().default(500),
      maxFirecrawlPagesPerRun: z.number().int().nonnegative().default(15),
    })
    .prefault({}),
  sources: z
    .array(
      z.discriminatedUnion("kind", [
        z.strictObject({ kind: z.literal("devpost"), cadence: cadenceSchema }),
        z.strictObject({ kind: z.literal("mlh"), cadence: cadenceSchema }),
        z.strictObject({ kind: z.literal("luma"), ...feedOptions }),
        z.strictObject({ kind: z.literal("rss"), ...feedOptions }),
        z.strictObject({ kind: z.literal("ics"), ...feedOptions }),
        // Every public Luma event near each active city (cities with ≥ 1 user; Athens always).
        z.strictObject({ kind: z.literal("luma-nearby"), cadence: cadenceSchema }),
        z.strictObject({ kind: z.literal("hacktrack"), cadence: cadenceSchema }),
        // Upcoming capture-the-flag security competitions from CTFtime's public API.
        z.strictObject({ kind: z.literal("ctftime"), cadence: cadenceSchema }),
        // A site with no feed: the links on a listing page that match `linkPattern`.
        z.strictObject({
          kind: z.literal("page"),
          ...feedOptions,
          linkPattern: z
            .string()
            .min(1)
            .refine(isValidRegExp, "must be a valid regular expression"),
          /** Fetch through Firecrawl (needs FIRECRAWL_API_KEY): for listings built by JavaScript. */
          render: z.boolean().optional(),
        }),
        // Curated Markdown table on GitHub (e.g. international SWE internship lists); 0 Firecrawl calls.
        z.strictObject({
          kind: z.literal("github-list"),
          ...feedOptions,
          locationPattern: z
            .string()
            .min(1)
            .refine(isValidRegExp, "must be a valid regular expression")
            .optional(),
          /** Rows in these places survive the `maxItems` cut (case-insensitive). */
          priorityPattern: z
            .string()
            .min(1)
            .refine(isValidRegExp, "must be a valid regular expression")
            .optional(),
          maxItems: z.number().int().positive().max(200).optional(),
        }),
        // Global developer conferences JSON dataset (developers.events/all-events.json).
        z.strictObject({
          kind: z.literal("developers-events"),
          ...feedOptions,
          locationPattern: z
            .string()
            .min(1)
            .refine(isValidRegExp, "must be a valid regular expression")
            .optional(),
          /** Rows in these places survive the `maxItems` cut (case-insensitive). */
          priorityPattern: z
            .string()
            .min(1)
            .refine(isValidRegExp, "must be a valid regular expression")
            .optional(),
          maxItems: z.number().int().positive().max(200).optional(),
        }),
        // Curated ML/AI summer schools YAML dataset (awesome-mlss summerschools.yml).
        z.strictObject({
          kind: z.literal("awesome-mlss"),
          ...feedOptions,
          maxItems: z.number().int().positive().max(200).optional(),
        }),
      ]),
    )
    .min(1)
    .superRefine((sources, ctx) => {
      // The name keys each source's failure streak, so two entries must never share one.
      const names = new Set<string>();
      const urls = new Set<string>();
      for (const [index, source] of sources.entries()) {
        const key = "name" in source ? feedName(source.kind, source) : source.kind;
        if (names.has(key)) {
          ctx.addIssue({ code: "custom", path: [index], message: `duplicate source "${key}"` });
        }
        names.add(key);
        if ("url" in source) {
          const urlKey = `${source.kind} ${source.url}`;
          if (urls.has(urlKey)) {
            ctx.addIssue({
              code: "custom",
              path: [index],
              message: `"${key}" repeats another feed's URL`,
            });
          }
          urls.add(urlKey);
        }
      }
    }),
});

export type ScoutConfig = z.infer<typeof scoutConfigSchema>;

/** A `topicFilter` source needs topics to check, or it would drop every post. */
export function checkTopicFilter(config: ScoutConfig): void {
  const filtered = config.sources.some((source) => "topicFilter" in source && source.topicFilter);
  if (filtered && config.keywords.topics.length === 0) {
    throw new ConfigError("a source has topicFilter: true but keywords.topics is empty");
  }
}
export type SourceConfig = ScoutConfig["sources"][number];

export class ConfigError extends Error {
  override name = "ConfigError";
}

export function parseScoutConfig(text: string): ScoutConfig {
  let raw: unknown;
  try {
    raw = parse(text);
  } catch (error) {
    if (error instanceof YAMLError) {
      // Position only: yaml's message quotes source lines, which may hold a feed URL with a token.
      const at = error.linePos?.[0];
      const where = at ? ` at line ${String(at.line)}, column ${String(at.col)}` : "";
      throw new ConfigError(`sources config is not valid YAML (${error.code})${where}`);
    }
    throw error;
  }
  const result = scoutConfigSchema.safeParse(raw);
  if (!result.success) {
    throw new ConfigError(`Invalid sources config:\n${z.prettifyError(result.error)}`);
  }
  checkTopicFilter(result.data);
  return result.data;
}

export async function loadScoutConfig(path: string): Promise<ScoutConfig> {
  return parseScoutConfig(await readFile(path, "utf8"));
}

const BUILTIN_LABELS: Record<string, string> = {
  devpost: "Devpost Hackathons",
  mlh: "Major League Hacking (MLH)",
  hacktrack: "HackTrack Europe",
  ctftime: "CTFtime (security competitions)",
  "luma-nearby": "Luma Local Events",
};

/** Public summary of globally tracked sources for the /sources page accordion. */
export function summarizeGlobalSources(config: ScoutConfig): GlobalSourceSummary[] {
  return config.sources.map((source) => ({
    name: "name" in source ? source.name : (BUILTIN_LABELS[source.kind] ?? source.kind),
    kind: source.kind,
    cadence: source.cadence,
    ...("city" in source && source.city !== undefined ? { cityId: source.city } : {}),
  }));
}
