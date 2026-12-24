import { createHmac, timingSafeEqual } from "node:crypto";
import { formatDay, formatEventDates, formatPlace } from "../../src/lib/format.js";
import { homeById } from "../../src/shared/cities.js";
import { finishReason } from "../../src/shared/reason.js";
import type { Profile } from "../../src/shared/profile.js";
import { isClosingSoon } from "../scoring/match.js";
import { candidatesFor } from "../scoring/score-user.js";
import type {
  DigestKind,
  DigestRecord,
  DigestStatus,
  PublicEvent,
  Store,
  UserEventStatus,
  UserScore,
} from "../store/store.js";
import type { Mailer, MailMessage } from "./mailer.js";

/** SPEC "Email digests via Resend": events scored ≥ 8 the user hasn't seen in a digest. */
export const DIGEST_MIN_SCORE = 8;
/** A digest is a short list, not a firehose. */
export const MAX_DIGEST_EVENTS = 10;
/** "Send digest now" is limited to 3/hour per user (SPEC "Failure handling"). */
export const SEND_NOW_PER_HOUR = 3;

/** Saved opportunities whose application deadline is within this many days get a digest nudge. */
export const SAVED_DEADLINE_DAYS = 7;

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
/** The cron runs twice a day: "daily" means once per ~day, whichever run comes first. */
const DAILY_GAP_MS = 20 * HOUR_MS;
const WEEKLY_GAP_MS = 6 * 24 * HOUR_MS;

export interface MailConfig {
  /** owner-only: only OWNER_EMAIL gets mail; everyone else's digest is recorded as "logged". */
  mode: "all" | "owner-only";
  ownerEmail: string | null;
  unsubscribeSecret: string;
  /** Base for links in the email (cron); Send now uses the request's own origin. */
  appUrl: string;
}

export interface DigestDeps {
  store: Store;
  mailer: Mailer;
  mail: MailConfig;
  now: () => Date;
}

/** The mail setup from env, or why digests can't be sent (the rest of the app still runs). */
export function mailFromEnv(
  env: NodeJS.ProcessEnv,
): { mailer: "resend"; apiKey: string; from: string; config: MailConfig } | { error: string } {
  const apiKey = env.RESEND_API_KEY ?? "";
  const from = env.RESEND_FROM ?? "";
  const secret = env.UNSUBSCRIBE_SECRET ?? "";
  const missing = [
    apiKey === "" ? "RESEND_API_KEY" : null,
    from === "" ? "RESEND_FROM" : null,
    secret.length < 16 ? "UNSUBSCRIBE_SECRET (16+ chars)" : null,
  ].filter((name) => name !== null);
  if (missing.length > 0) return { error: `missing ${missing.join(", ")}` };
  const owner = (env.OWNER_EMAIL ?? "").trim();
  return {
    mailer: "resend",
    apiKey,
    from,
    config: {
      // Anything but an explicit "all" keeps the safe owner-only mode.
      mode: env.MAIL_MODE === "all" ? "all" : "owner-only",
      ownerEmail: owner === "" ? null : owner,
      unsubscribeSecret: secret,
      appUrl: (env.APP_URL ?? "https://www.meetlineup.app").replace(/\/+$/, ""),
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Unsubscribe tokens: `<user id>.<HMAC>`, so the link works without signing in.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function signature(secret: string, userId: string): string {
  return createHmac("sha256", secret).update(`unsubscribe:${userId}`).digest("base64url");
}

export function unsubscribeToken(secret: string, userId: string): string {
  return `${userId}.${signature(secret, userId)}`;
}

/** The user id a token was signed for, or null when it is malformed or forged. */
export function verifyUnsubscribeToken(secret: string, token: string): string | null {
  const [userId, mac, ...rest] = token.split(".");
  if (userId === undefined || mac === undefined || rest.length > 0 || !UUID.test(userId))
    return null;
  const expected = Buffer.from(signature(secret, userId));
  const actual = Buffer.from(mac);
  return actual.length === expected.length && timingSafeEqual(actual, expected) ? userId : null;
}

// ---------------------------------------------------------------------------------------------
// Picks and timing (pure: unit-tested directly).

export interface DigestPick {
  event: PublicEvent;
  score: number;
  reason: string | null;
}

/** Events already in a digest the user got (or would have, in owner-only mode). */
export function seenEventIds(history: readonly DigestRecord[]): Set<number> {
  return new Set(
    history.filter((digest) => digest.status !== "failed").flatMap((digest) => digest.eventIds),
  );
}

/**
 * Fresh LLM scores of 8+ for the current profile, on events the user could see in the feed
 * (not dismissed, not ended, not hidden by format or travel), not yet sent. Best first.
 */
export function digestPicks(
  profile: Profile,
  events: readonly PublicEvent[],
  statuses: ReadonlyMap<number, UserEventStatus>,
  scores: readonly UserScore[],
  seen: ReadonlySet<number>,
  now: Date,
  addedByMe: ReadonlySet<number> = new Set(),
  fromWatchedSources: ReadonlySet<number> = new Set(),
): DigestPick[] {
  const fresh = new Map(
    scores
      .filter(
        (score) =>
          score.model === "haiku" &&
          score.profileHash === profile.profileHash &&
          score.score >= DIGEST_MIN_SCORE,
      )
      .map((score) => [score.eventId, score]),
  );
  const picks: DigestPick[] = [];
  for (const candidate of candidatesFor(
    profile,
    events,
    statuses,
    now,
    addedByMe,
    fromWatchedSources,
  )) {
    if (candidate.event.registration === "waitlist") continue;
    const score = fresh.get(candidate.event.id);
    if (score === undefined || seen.has(candidate.event.id)) continue;
    picks.push({ event: candidate.event, score: score.score, reason: score.reason });
  }
  // Candidates come soonest-first within a heuristic tier; a stable sort by score keeps that.
  picks.sort((a, b) => b.score - a.score);
  return picks.slice(0, MAX_DIGEST_EVENTS);
}

/** Saved opportunities whose application deadline closes within SAVED_DEADLINE_DAYS, soonest first. */
export function savedDeadlineReminders(
  events: readonly PublicEvent[],
  statuses: ReadonlyMap<number, UserEventStatus>,
  now: Date,
  excludeIds: ReadonlySet<number> = new Set(),
): PublicEvent[] {
  return events
    .filter(
      (event) =>
        (!event.registration || event.registration === "open") &&
        statuses.get(event.id) === "saved" &&
        !excludeIds.has(event.id) &&
        isClosingSoon(event, now, SAVED_DEADLINE_DAYS),
    )
    .sort((a, b) => {
      const aTime = a.applyDeadline ?? "9999";
      const bTime = b.applyDeadline ?? "9999";
      return aTime < bTime ? -1 : aTime > bTime ? 1 : a.id - b.id;
    });
}

/** Monday in the user's own city (UTC for "Other / anywhere"), so the email lands that morning. */
function isMondayFor(profile: Profile, now: Date): boolean {
  const timeZone = (profile.cityId === null ? undefined : homeById(profile.cityId))?.timezone;
  const weekday = new Intl.DateTimeFormat("en-US", {
    timeZone: timeZone ?? "UTC",
    weekday: "short",
  }).format(now);
  return weekday === "Mon";
}

/** Whether the cron owes this user a scheduled digest now. Failed sends don't count: they retry. */
export function scheduledDigestDue(
  profile: Profile,
  history: readonly DigestRecord[],
  now: Date,
): boolean {
  if (profile.digestFrequency === "off") return false;
  const last = history.find((digest) => digest.kind === "scheduled" && digest.status !== "failed");
  const since = last === undefined ? Infinity : now.getTime() - Date.parse(last.sentAt);
  if (profile.digestFrequency === "daily") return since >= DAILY_GAP_MS;
  return isMondayFor(profile, now) && since >= WEEKLY_GAP_MS;
}

// ---------------------------------------------------------------------------------------------
// The email.

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/** Only http(s) links reach an email; anything else falls back to the app. */
function safeLink(url: string | null, fallback: string): string {
  return url !== null && /^https?:\/\//i.test(url) ? url : fallback;
}

const ACCESS_LABEL: Record<string, string> = {
  open: "Open",
  application: "Application required",
  invite: "Invite only",
};

function metaLine(event: PublicEvent): string {
  const parts = [
    formatEventDates(event.startsAt, event.endsAt, event.timezone),
    formatPlace(event),
  ];
  const access = event.accessType === null ? undefined : ACCESS_LABEL[event.accessType];
  if (access !== undefined) parts.push(access);
  if (event.applyDeadline !== null)
    parts.push(`apply by ${formatDay(event.applyDeadline, event.timezone)}`);
  return parts.join(" · ");
}

export function renderDigest(
  displayName: string,
  picks: readonly DigestPick[],
  appUrl: string,
  unsubscribeUrl: string,
  closingSaved: readonly PublicEvent[] = [],
): Omit<MailMessage, "to"> {
  const count = picks.length;
  const savedCount = closingSaved.length;
  const subject =
    count === 0 && savedCount > 0
      ? savedCount === 1
        ? `Deadline soon: ${closingSaved[0]?.title ?? ""}`
        : `${String(savedCount)} saved deadlines closing soon`
      : count === 1
        ? `1 opportunity that fits you: ${picks[0]?.event.title ?? ""}`
        : `${String(count)} opportunities that fit you`;
  const feedUrl = `${appUrl}/app`;
  const settingsUrl = `${appUrl}/onboarding`;
  const ink = "#10261c";
  const paper = "#f4f6f2";
  const card = "#ffffff";
  const muted = "#52635a";
  const rule = "#ced7cd";
  const accent = "#0c6b46";
  const font = "'Helvetica Neue',Helvetica,Arial,sans-serif";

  const rows = picks
    .map((pick) => {
      const link = safeLink(pick.event.registerUrl ?? pick.event.canonicalUrl, feedUrl);
      const reason =
        pick.reason === null
          ? ""
          : `<p style="margin:8px 0 0;font:15px/1.45 ${font};color:${ink}">${escapeHtml(finishReason(pick.reason))}</p>`;
      // The app's score line: a tenth of the width per point, the number at its tip.
      const line = `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:10px 0 0"><tr>
<td width="${String(pick.score * 9)}%" valign="middle"><div style="height:7px;font-size:0;line-height:0;background:${accent}">&nbsp;</div></td>
<td width="1%" style="padding:0 10px;font:700 24px/1 ${font};color:${accent}">${String(pick.score)}</td>
<td valign="middle"><div style="height:1px;font-size:0;line-height:0;background:${rule}">&nbsp;</div></td>
</tr></table>`;
      return `<tr><td style="padding:0 4px 22px">
<a href="${escapeHtml(link)}" style="font:700 18px/1.25 ${font};color:${ink};text-decoration:none">${escapeHtml(pick.event.title)}</a>
<p style="margin:4px 0 0;font:14px/1.4 ${font};color:${muted}">${escapeHtml(metaLine(pick.event))}</p>${reason}
${line}
</td></tr>`;
    })
    .join("\n");

  const deadlineRows =
    savedCount === 0
      ? ""
      : `<tr><td style="padding:16px 4px 10px"><h2 style="margin:0;font:700 20px/1.2 ${font};color:${ink}">Closing soon from your Saved list</h2></td></tr>\n` +
        closingSaved
          .map((event) => {
            const link = safeLink(event.registerUrl ?? event.canonicalUrl, feedUrl);
            const due =
              event.applyDeadline === null
                ? ""
                : `Apply by ${formatDay(event.applyDeadline, event.timezone)}`;
            return `<tr><td style="padding:0 0 10px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:${card};border:1px solid ${rule};border-radius:12px">
<tr><td style="padding:14px 16px">
<a href="${escapeHtml(link)}" style="font:700 16px/1.25 ${font};color:${ink};text-decoration:none">${escapeHtml(event.title)}</a>
<p style="margin:4px 0 0;font:600 13px/1.4 ${font};color:${ink}">${escapeHtml(due)}</p>
</td></tr></table></td></tr>`;
          })
          .join("\n");

  const heading =
    count === 0 && savedCount > 0
      ? `Hi ${displayName}, ${savedCount === 1 ? "one saved opportunity closes" : `${String(savedCount)} saved opportunities close`} soon.`
      : `Hi ${displayName}, ${count === 1 ? "one opportunity scored" : `${String(count)} opportunities scored`} 8+ for you.`;
  const subtitle =
    count === 0 && savedCount > 0
      ? "Application deadlines in the next 7 days."
      : "New since your last digest, best fit first.";

  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:0;background:${paper}">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:${paper}"><tr><td align="center" style="padding:0 12px 32px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px">
<tr><td style="padding:28px 4px 0;font:700 18px/1 ${font};color:${ink}">Lineup</td></tr>
<tr><td style="padding:28px 4px 16px">
<h1 style="margin:0;font:700 28px/1.15 ${font};letter-spacing:-.03em;color:${ink}">${escapeHtml(heading)}</h1>
<p style="margin:10px 0 0;font:15px/1.5 ${font};color:${muted}">${escapeHtml(subtitle)}</p>
</td></tr>
${rows}
${deadlineRows}
<tr><td style="padding:8px 0 0"><a href="${escapeHtml(feedUrl)}" style="display:inline-block;background:${ink};color:${card};font:600 15px/1 ${font};padding:14px 22px;border-radius:8px;text-decoration:none">Open your lineup</a></td></tr>
<tr><td style="padding:28px 4px 0;font:12px/1.5 ${font};color:${muted}">You get this because your Lineup digest is on. <a href="${escapeHtml(settingsUrl)}" style="color:${muted}">Change how often</a> or <a href="${escapeHtml(unsubscribeUrl)}" style="color:${muted}">unsubscribe</a>.</td></tr>
</table></td></tr></table></body></html>`;

  const text = [
    heading,
    "",
    ...picks.flatMap((pick) => [
      `${String(pick.score)}/10  ${pick.event.title}`,
      `   ${metaLine(pick.event)}`,
      ...(pick.reason === null ? [] : [`   ${finishReason(pick.reason)}`]),
      `   ${safeLink(pick.event.registerUrl ?? pick.event.canonicalUrl, feedUrl)}`,
      "",
    ]),
    ...(savedCount === 0
      ? []
      : [
          "Closing soon from your Saved list:",
          ...closingSaved.flatMap((event) => [
            `!  ${event.title}${event.applyDeadline === null ? "" : ` (apply by ${formatDay(event.applyDeadline, event.timezone)})`}`,
            `   ${safeLink(event.registerUrl ?? event.canonicalUrl, feedUrl)}`,
            "",
          ]),
        ]),
    `Open your lineup: ${feedUrl}`,
    `Unsubscribe: ${unsubscribeUrl}`,
  ].join("\n");

  return {
    subject,
    html,
    text,
    headers: {
      "List-Unsubscribe": `<${unsubscribeUrl}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Sending.

export type DigestOutcome =
  | { status: Exclude<DigestStatus, "failed">; eventIds: number[] }
  | { status: "failed"; eventIds: number[]; error: string }
  | { status: "empty" | "not_onboarded" | "no_email" };

/**
 * Builds and sends one user's digest, and records it in `digests` (except when there is nothing
 * new to send). Owner-only mode records other users' digests as "logged" without mailing them.
 */
export async function sendDigest(
  deps: DigestDeps,
  userId: string,
  kind: DigestKind,
  options: { email?: string | null; appUrl?: string } = {},
): Promise<DigestOutcome> {
  const { store } = deps;
  const now = deps.now();
  const profile = await store.getProfile(userId);
  if (profile === null) return { status: "not_onboarded" };
  const [events, statuses, scores, links, sourceLinks, history] = await Promise.all([
    store.readyEvents(now),
    store.statusesFor(userId),
    store.scoresFor(userId),
    store.linkEventIdsFor(userId),
    store.sourceEventIdsFor(userId),
    store.digestsSince(userId, new Date(0)),
  ]);
  const picks = digestPicks(
    profile,
    events,
    statuses,
    scores,
    seenEventIds(history),
    now,
    links,
    sourceLinks,
  );
  const recentCutoff = now.getTime() - SAVED_DEADLINE_DAYS * DAY_MS;
  const recentlyReminded = seenEventIds(
    history.filter((digest) => Date.parse(digest.sentAt) >= recentCutoff),
  );
  const pickIds = new Set(picks.map((pick) => pick.event.id));
  const closingSaved = savedDeadlineReminders(
    events,
    statuses,
    now,
    new Set([...pickIds, ...recentlyReminded]),
  );
  if (picks.length === 0 && closingSaved.length === 0) return { status: "empty" };
  const email = options.email === undefined ? await store.userEmail(userId) : options.email;
  if (email === null || email === "") return { status: "no_email" };

  const eventIds = [
    ...picks.map((pick) => pick.event.id),
    ...closingSaved.map((event) => event.id),
  ];
  const { mail } = deps;
  const ownerOnly =
    mail.mode === "owner-only" && email.toLowerCase() !== mail.ownerEmail?.toLowerCase();
  if (ownerOnly) {
    await store.recordDigest(userId, { kind, eventIds, resendId: null, status: "logged" }, now);
    return { status: "logged", eventIds };
  }

  const appUrl = options.appUrl ?? mail.appUrl;
  const unsubscribeUrl = `${appUrl}/api/unsubscribe?token=${encodeURIComponent(
    unsubscribeToken(mail.unsubscribeSecret, userId),
  )}`;
  const message = renderDigest(profile.displayName, picks, appUrl, unsubscribeUrl, closingSaved);
  let resendId: string | null;
  try {
    resendId = await deps.mailer.send({ ...message, to: email });
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error);
    await store.recordDigest(userId, { kind, eventIds, resendId: null, status: "failed" }, now);
    return { status: "failed", eventIds, error: text };
  }
  // Recorded outside the send's catch: once Resend has the mail, it is never reported as failed.
  await store.recordDigest(userId, { kind, eventIds, resendId, status: "sent" }, now);
  return { status: "sent", eventIds };
}

/** One digest at a time per user in this process, so a burst of Send now presses mails once. */
const sendingNow = new Set<string>();

/**
 * Send now: 3/hour per user, one at a time. "busy" while a press is still running, "rate_limited"
 * past the cap.
 */
export async function sendDigestNow(
  deps: DigestDeps,
  userId: string,
  options: { email: string | null; appUrl: string },
): Promise<DigestOutcome | { status: "busy" | "rate_limited" }> {
  if (sendingNow.has(userId)) return { status: "busy" };
  sendingNow.add(userId);
  try {
    if (!(await sendNowAllowed(deps.store, userId, deps.now()))) return { status: "rate_limited" };
    return await sendDigest(deps, userId, "manual", options);
  } finally {
    sendingNow.delete(userId);
  }
}

/**
 * Whether the user may press "Send digest now" again: 3 digests mailed (or logged) per hour. A send
 * the mail service refused doesn't count, so a bad mail setup can't lock the button for an hour.
 */
export async function sendNowAllowed(store: Store, userId: string, now: Date): Promise<boolean> {
  const recent = await store.digestsSince(userId, new Date(now.getTime() - HOUR_MS));
  const used = recent.filter((digest) => digest.kind === "manual" && digest.status !== "failed");
  return used.length < SEND_NOW_PER_HOUR;
}

export interface DigestRunSummary {
  due: number;
  sent: number;
  logged: number;
  empty: number;
  failed: number;
  errors: string[];
}

/** Cron step after scoring: every onboarded user whose daily/weekly digest is due. */
export async function sendDueDigests(deps: DigestDeps): Promise<DigestRunSummary> {
  const summary: DigestRunSummary = { due: 0, sent: 0, logged: 0, empty: 0, failed: 0, errors: [] };
  const now = deps.now();
  const since = new Date(now.getTime() - 8 * 24 * HOUR_MS);
  for (const userId of await deps.store.onboardedUserIds()) {
    try {
      const profile = await deps.store.getProfile(userId);
      if (profile === null) continue;
      const history = await deps.store.digestsSince(userId, since);
      if (!scheduledDigestDue(profile, history, now)) continue;
      summary.due++;
      const outcome = await sendDigest(deps, userId, "scheduled");
      if (outcome.status === "sent") summary.sent++;
      else if (outcome.status === "logged") summary.logged++;
      else if (outcome.status === "failed") {
        summary.failed++;
        if (!summary.errors.includes(outcome.error)) summary.errors.push(outcome.error);
      } else summary.empty++;
    } catch (error) {
      // One user's bad row must not stop everyone else's digest. No user ids in public logs.
      summary.failed++;
      const text = error instanceof Error ? error.message : String(error);
      if (!summary.errors.includes(text)) summary.errors.push(text);
    }
  }
  return summary;
}
