import type { FeedEvent } from "../shared/api.ts";
import { homeById } from "../shared/cities.ts";
import type { Format, Profile, Stage } from "../shared/profile.ts";

/**
 * Builds a clean, self-contained prompt combining one event's verified facts with the user's
 * non-identifying profile preferences so they can ask their own AI (ChatGPT, Claude, Gemini)
 * follow-up questions at zero API cost to Lineup.
 */

/** Maximum percent-encoded query length so even non-ASCII prompts stay safely under URL limits. */
const MAX_ENCODED_QUERY_CHARS = 3500;

const FORMAT_LABELS: Record<Format, string> = {
  local: "in person nearby",
  online: "online",
  travel: "willing to travel",
};

const ACCESS_LABELS: Record<NonNullable<FeedEvent["accessType"]>, string> = {
  open: "Open registration",
  application: "Application required",
  invite: "Invite only",
};

function formatDay(iso: string, timezone: string): string {
  try {
    return new Intl.DateTimeFormat("en-GB", {
      timeZone: timezone,
      day: "numeric",
      month: "short",
      year: "numeric",
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}

function formatWhen(event: FeedEvent): string | null {
  if (event.startsAt === null) return null;
  const start = formatDay(event.startsAt, event.timezone);
  if (event.endsAt === null) return `${start} (${event.timezone})`;
  const end = formatDay(event.endsAt, event.timezone);
  return start === end ? `${start} (${event.timezone})` : `${start} – ${end} (${event.timezone})`;
}

function formatWhere(event: FeedEvent): string {
  if (event.isOnline) return "Online";
  const cityCountry = [event.city, event.country].filter((part) => part !== null).join(", ");
  if (event.locationText !== "") return event.locationText;
  return cityCountry !== "" ? cityCountry : "Location not stated";
}

const STAGE_LABELS: Record<Stage, string> = {
  high_school: "High school student",
  undergrad: "University student",
  grad: "Master's / PhD student",
  early_career: "Graduate / Founder",
};

export type AskAiProfile = Pick<
  Profile,
  "age" | "cityId" | "stage" | "formats" | "interests" | "goals"
>;

/** Composes the prompt to hand off to ChatGPT, Claude, Gemini or any other AI assistant. */
export function buildAskAiPrompt(event: FeedEvent, profile: AskAiProfile | null): string {
  const lines: string[] = [
    "I'm considering this tech event and want your honest advice:",
    "",
    `Event: ${event.title}`,
    `Link: ${event.url}`,
  ];
  if (event.registerUrl !== null && event.registerUrl !== event.url) {
    lines.push(`Registration link: ${event.registerUrl}`);
  }
  const typeLine = event.organiser !== null ? `${event.type} by ${event.organiser}` : event.type;
  lines.push(`Type: ${typeLine}`);
  const when = formatWhen(event);
  if (when !== null) lines.push(`When: ${when}`);
  lines.push(`Where: ${formatWhere(event)}`);

  if (event.accessType !== null) {
    const accessParts = [ACCESS_LABELS[event.accessType]];
    if (event.applyDeadline !== null) {
      accessParts.push(`apply by ${formatDay(event.applyDeadline, event.timezone)}`);
    }
    if (event.resultsDate !== null) {
      accessParts.push(`results ${formatDay(event.resultsDate, event.timezone)}`);
    }
    lines.push(`Access: ${accessParts.join(", ")}`);
  }
  if (event.cost !== null) lines.push(`Cost: ${event.cost}`);
  if (event.prizes !== null) lines.push(`Prizes: ${event.prizes}`);
  if (event.travelSupport !== null) lines.push(`Travel support: ${event.travelSupport}`);
  if (event.eligibility !== null) lines.push(`Eligibility: ${event.eligibility}`);
  if (event.selectivity !== null) lines.push(`Selectivity: ${event.selectivity}`);
  if (event.summary !== null) lines.push(`Summary: ${event.summary}`);
  if (event.unverifiedFields.length > 0) {
    lines.push(`Unverified (check the event page): ${event.unverifiedFields.join(", ")}`);
  }
  if (event.scoreSource === "llm" && event.reason !== null) {
    lines.push(`Lineup match: ${String(event.score)}/10 — ${event.reason}`);
  }

  if (profile !== null) {
    const about: string[] = [];
    if (profile.age !== null) about.push(`Age: ${String(profile.age)}`);
    if (profile.stage !== null) about.push(`Stage: ${STAGE_LABELS[profile.stage]}`);
    const home = profile.cityId === null ? undefined : homeById(profile.cityId);
    about.push(home !== undefined ? `City: ${home.name}, ${home.country}` : "City: Anywhere");
    if (profile.formats.length > 0) {
      about.push(`Formats: ${profile.formats.map((format) => FORMAT_LABELS[format]).join(", ")}`);
    }
    if (profile.interests.length > 0) {
      about.push(`Interests: ${profile.interests.join(", ")}`);
    }
    if (profile.goals.trim() !== "") {
      about.push(`Goal: ${profile.goals.trim()}`);
    }
    if (about.length > 0) {
      lines.push("", "About me:", ...about);
    }
  }

  lines.push(
    "",
    "Please check the event link for any missing details and help me decide if it's worth attending or applying to, what to watch out for, and answer my follow-up questions.",
  );
  return lines.join("\n");
}

/** Clamps by percent-encoded length without splitting surrogate pairs (safe for Greek/emoji text). */
function clampForUrl(prompt: string): string {
  if (encodeURIComponent(prompt).length <= MAX_ENCODED_QUERY_CHARS) return prompt;
  const ellipsisLen = encodeURIComponent("…").length;
  const budget = MAX_ENCODED_QUERY_CHARS - ellipsisLen;
  let used = 0;
  let out = "";
  for (const char of prompt) {
    const cost = encodeURIComponent(char).length;
    if (used + cost > budget) break;
    out += char;
    used += cost;
  }
  return `${out}…`;
}

/** Pre-filled ChatGPT web URL (`https://chatgpt.com/?q=...`). */
export function chatGptUrl(prompt: string): string {
  const url = new URL("https://chatgpt.com/");
  url.searchParams.set("q", clampForUrl(prompt));
  return url.toString();
}

/** Pre-filled Claude web URL (`https://claude.ai/new?q=...`). */
export function claudeUrl(prompt: string): string {
  const url = new URL("https://claude.ai/new");
  url.searchParams.set("q", clampForUrl(prompt));
  return url.toString();
}

/** Copies the prompt to the clipboard via the Async Clipboard API. */
export async function copyPrompt(prompt: string): Promise<boolean> {
  if (typeof navigator === "undefined") return false;
  try {
    await navigator.clipboard.writeText(prompt);
    return true;
  } catch {
    return false;
  }
}
