import { publicUrl } from "../pipeline/normalize.js";
import { z } from "zod";
import type {
  AddLinkLine,
  AddSourceResponse,
  ClearDismissedResponse,
  DigestResponse,
  EventStatusResponse,
  GoersResponse,
  FeedEvent,
  FeedResponse,
  MeResponse,
  RemoveSourceResponse,
  ScoreResponse,
  SourcesResponse,
} from "../../src/shared/api.js";
import { homeById } from "../../src/shared/cities.js";
import { profileInputSchema } from "../../src/shared/profile.js";
import { AuthError, bearerToken, type AuthUser } from "../auth/auth.js";
import { sendDigestNow, verifyUnsubscribeToken, type DigestDeps } from "../digest/digest.js";
import { addByLink } from "../links/add-by-link.js";
import { buildFeed, type FeedItem } from "../scoring/feed.js";
import { profileHash } from "../scoring/match.js";
import {
  DAILY_SCORE_CALLS,
  SCORE_TIME_BUDGET_MS,
  scoreUser,
  startOfUtcDay,
  TOP_CANDIDATES,
} from "../scoring/score-user.js";
import {
  addWatchedSource,
  MAX_WATCHED_SOURCES,
  type AddSourceError,
} from "../sources/watched-sources.js";
import { utcDay } from "../stats/active-users.js";
import type { Services } from "./services.js";

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
}

const MAX_BODY_BYTES = 16_384;

class HttpError extends Error {
  readonly status: number;
  readonly body: Record<string, unknown>;

  constructor(status: number, body: Record<string, unknown>) {
    super(String(body.error));
    this.status = status;
    this.body = body;
  }
}

export function httpErrorResponse(error: unknown): Response | null {
  return error instanceof HttpError ? json(error.body, error.status) : null;
}

async function readTextCapped(request: Request): Promise<string> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_BODY_BYTES) throw new HttpError(413, { error: "too_large" });
  if (request.body === null) return "";
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BODY_BYTES) {
      await reader.cancel();
      throw new HttpError(413, { error: "too_large" });
    }
    text += decoder.decode(value, { stream: true });
  }
  return text + decoder.decode();
}

async function readJson(request: Request): Promise<unknown> {
  const text = await readTextCapped(request);
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new HttpError(400, { error: "invalid_json" });
  }
}

interface Session {
  user: AuthUser;
  token: string;
}

/** 401 makes the client refresh its session or show sign-in (SPEC "Failure handling: Auth"). */
async function requireSession(request: Request, services: Services): Promise<Session> {
  const token = bearerToken(request);
  const user = token === null ? null : await services.auth.verify(token);
  if (token === null || user === null) throw new HttpError(401, { error: "unauthorized" });
  await recordActivity(services, user.id);
  return { user, token };
}

/** Users already recorded today by this process, so most requests skip the write. */
const recordedToday = new WeakMap<Services, { day: string; users: Set<string> }>();

/**
 * Active users (npm run stats): one user_activity row per user per UTC day with a signed-in
 * request. Measuring must never break the app, so a failed write is logged and retried on the
 * user's next request instead of failing this one.
 */
async function recordActivity(services: Services, userId: string): Promise<void> {
  const day = utcDay(services.now());
  let seen = recordedToday.get(services);
  if (seen === undefined || seen.day !== day) {
    seen = { day, users: new Set() };
    recordedToday.set(services, seen);
  }
  if (seen.users.has(userId)) return;
  try {
    await services.store.recordActivity(userId, day);
    seen.users.add(userId);
  } catch {
    console.error("Activity write failed");
  }
}

export async function getMe(request: Request, services: Services): Promise<Response> {
  const { user, token } = await requireSession(request, services);
  const now = services.now();
  const [profile, callsToday] = await Promise.all([
    services.store.forUser(user.id, token).getProfile(),
    services.store.llmCallsSince(user.id, "score", startOfUtcDay(now), { interactiveOnly: true }),
  ]);
  const scoringCapped = callsToday >= DAILY_SCORE_CALLS;
  const body: MeResponse = {
    user,
    profile:
      profile === null
        ? null
        : {
            displayName: profile.displayName,
            age: profile.age,
            cityId: profile.cityId,
            stage: profile.stage,
            opportunityTypes: profile.opportunityTypes,
            formats: profile.formats,
            interests: profile.interests,
            goals: profile.goals,
            socialUrl: profile.socialUrl,
            showGoing: profile.showGoing,
            digestFrequency: profile.digestFrequency,
            profileHash: profile.profileHash,
            onboardedAt: profile.onboardedAt,
          },
    scoringCapped,
  };
  return json(body);
}

/** Saves onboarding or settings and returns at once: never calls the LLM (SPEC "When it runs"). */
export async function putMe(request: Request, services: Services): Promise<Response> {
  const { user, token } = await requireSession(request, services);
  const parsed = profileInputSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      fields[key] ??= issue.message;
    }
    return json({ error: "invalid_profile", fields }, 400);
  }
  const input = parsed.data;
  if (input.cityId !== null && homeById(input.cityId) === undefined)
    return json({ error: "invalid_profile", fields: { cityId: "Unknown city" } }, 400);
  const mine = services.store.forUser(user.id, token);
  const nextHash = profileHash(input);
  const now = services.now();
  const existing = await mine.getProfile();
  // When the user hit today's interactive AI scoring limit, allow non-scoring edits and reverting
  // to a cached profile hash, but block switching to a brand-new uncached profile until midnight UTC.
  if (existing !== null && existing.profileHash !== nextHash) {
    const [scores, callsToday] = await Promise.all([
      mine.scores(),
      services.store.llmCallsSince(user.id, "score", startOfUtcDay(now), { interactiveOnly: true }),
    ]);
    const cached = scores.some(
      (score) => score.model === "haiku" && score.profileHash === nextHash,
    );
    if (!cached && callsToday >= DAILY_SCORE_CALLS) {
      return json(
        {
          error: "scoring_cap_reached",
          fields: {
            form: "You've reached today's AI re-scoring limit. You can still update your name, link, Who's Going, or digests — and change your city, age, formats, interests, or goals again after midnight UTC.",
          },
        },
        429,
      );
    }
  }
  const profile = await mine.saveProfile(input, nextHash, now);
  return json({ profile });
}

/** Background scoring of the top 50 unscored candidates; a no-op while scores are fresh. */
export async function postScore(request: Request, services: Services): Promise<Response> {
  const { user } = await requireSession(request, services);
  const result = await scoreUser(services, user.id, TOP_CANDIDATES, {
    timeBudgetMs: SCORE_TIME_BUDGET_MS,
  });
  const body: ScoreResponse = {
    status: result.status,
    llmScored: result.llmScored,
    heuristic: result.heuristic,
    ...(result.capped === true ? { capped: true } : {}),
  };
  return json(body, result.status === "not_onboarded" ? 409 : 200);
}

const feedQuerySchema = z.object({
  view: z.enum(["all", "saved", "going", "dismissed"]).catch("all"),
  min: z.coerce.number().int().min(0).max(10).catch(0),
  closingSoon: z.boolean().catch(false),
  /** One type or several, comma-separated: "hackathon,fellowship". Empty means every type. */
  types: z
    .string()
    .regex(/^[a-z_]{1,30}(,[a-z_]{1,30}){0,19}$/)
    .nullable()
    .catch(null)
    .transform((value) => (value === null ? [] : [...new Set(value.split(","))])),
  format: z.enum(["online", "local", "travel"]).nullable().catch(null),
});

function toFeedEvent(item: FeedItem, addedByMe: boolean, goingCount: number): FeedEvent {
  const { event } = item;
  return {
    id: event.id,
    title: event.title,
    type: event.type,
    organiser: event.organiser,
    url: publicUrl(event),
    registerUrl: event.registerUrl,
    ...(event.registration && event.registration !== "open"
      ? { registration: event.registration }
      : {}),
    startsAt: event.startsAt,
    endsAt: event.endsAt,
    timezone: event.timezone,
    locationText: event.locationText,
    city: event.city,
    country: event.country,
    isOnline: event.isOnline,
    accessType: event.accessType,
    applyDeadline: event.applyDeadline,
    resultsDate: event.resultsDate,
    cost: event.cost,
    travelSupport: event.travelSupport,
    prizes: event.prizes,
    eligibility: event.eligibility,
    selectivity: event.selectivity,
    summary: event.summary,
    tags: event.tags,
    unverifiedFields: event.unverifiedFields,
    tier: item.tier,
    score: item.score,
    reason: item.reason,
    scoreParts: item.parts,
    scoreSource: item.source,
    status: item.status,
    addedByMe,
    goingCount,
  };
}

export async function getFeed(request: Request, services: Services): Promise<Response> {
  const { user, token } = await requireSession(request, services);
  const params = new URL(request.url).searchParams;
  const query = feedQuerySchema.parse({
    view: params.get("view") ?? undefined,
    min: params.get("min") ?? undefined,
    closingSoon: params.get("closing") === "1",
    types: params.get("type"),
    format: params.get("format"),
  });
  const mine = services.store.forUser(user.id, token);
  const now = services.now();
  const [profile, events, statuses, scores, linkIds, sourceIds, callsToday] = await Promise.all([
    mine.getProfile(),
    mine.readyEvents(now),
    mine.statuses(),
    mine.scores(),
    mine.linkEventIds(),
    mine.sourceEventIds(),
    services.store.llmCallsSince(user.id, "score", startOfUtcDay(now), { interactiveOnly: true }),
  ]);
  if (profile === null) return json({ error: "not_onboarded" }, 409);
  const capped = callsToday >= DAILY_SCORE_CALLS;
  const feed = buildFeed(profile, events, statuses, scores, now, query, linkIds, capped, sourceIds);
  const going = await mine.goingCounts(feed.items.map((item) => item.event.id));
  const body: FeedResponse = {
    events: feed.items.map((item) =>
      toFeedEvent(item, linkIds.has(item.event.id), going.get(item.event.id) ?? 0),
    ),
    scoringPending: feed.scoringPending,
    scoringState: feed.scoringState,
    unscoredCount: feed.unscoredCount,
    tonightCount: feed.tonightCount,
    preview: feed.preview,
  };
  return json(body);
}

const recommendationIds = z.array(z.number().int().positive()).max(50);
const recommendationBody = z.strictObject({ seen: recommendationIds, opened: recommendationIds });

export async function postRecommendations(request: Request, services: Services): Promise<Response> {
  const { user, token } = await requireSession(request, services);
  const parsed = recommendationBody.safeParse(await readJson(request));
  if (!parsed.success) return json({ error: "invalid_recommendations" }, 400);
  const { seen, opened } = parsed.data;
  await services.store.forUser(user.id, token).recordRecommendations(seen, opened, services.now());
  return json({ ok: true });
}

const statusBodySchema = z.object({
  status: z.enum(["saved", "going", "dismissed", "hidden"]).nullable(),
});

/** Save / Going / Dismiss / Hide on one event; null clears it (the action toggles off). */
export async function postEventStatus(
  request: Request,
  services: Services,
  rawId: string,
): Promise<Response> {
  const { user, token } = await requireSession(request, services);
  const eventId = /^\d{1,15}$/.test(rawId) ? Number(rawId) : null;
  if (eventId === null) return json({ error: "not_found" }, 404);
  const parsed = statusBodySchema.safeParse(await readJson(request));
  if (!parsed.success) return json({ error: "invalid_status" }, 400);
  const { status } = parsed.data;
  const saved = await services.store
    .forUser(user.id, token)
    .setStatus(eventId, status, services.now());
  if (!saved) return json({ error: "not_found" }, 404);
  const body: EventStatusResponse = { eventId, status };
  return json(body);
}

/** Permanently removes every currently dismissed event from the Dismissed tab ('hidden'). */
export async function postClearDismissed(request: Request, services: Services): Promise<Response> {
  const { user, token } = await requireSession(request, services);
  const cleared = await services.store.forUser(user.id, token).clearDismissed(services.now());
  const body: ClearDismissedResponse = { cleared };
  return json(body);
}

function eventIdFrom(raw: string): number | null {
  return /^\d{1,15}$/.test(raw) ? Number(raw) : null;
}

/** Who's Going: opted-in goers of a ready event, for signed-in users only. */
export async function getEventGoers(
  request: Request,
  services: Services,
  rawId: string,
): Promise<Response> {
  const { user, token } = await requireSession(request, services);
  const eventId = eventIdFrom(rawId);
  if (eventId === null) return json({ error: "not_found" }, 404);
  const body: GoersResponse = {
    goers: await services.store.forUser(user.id, token).goers(eventId),
  };
  return json(body);
}

const fromUrlSchema = z.object({ url: z.string().max(4_000) });

/**
 * Add-by-link. Streams newline-delimited JSON (AddLinkLine): a line per stage (Fetching → Reading →
 * Scoring) so the client shows real progress, then the result line.
 */
export async function postEventFromUrl(request: Request, services: Services): Promise<Response> {
  const { user, token } = await requireSession(request, services);
  const parsed = fromUrlSchema.safeParse(await readJson(request));
  if (!parsed.success) return json({ error: "invalid_url" }, 400);
  const mine = services.store.forUser(user.id, token);
  const deps = { ...services, linkHttp: services.linkHttp(user.id) };
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const write = (line: AddLinkLine): void => {
        controller.enqueue(encoder.encode(`${JSON.stringify(line)}\n`));
      };
      try {
        const result = await addByLink(deps, mine, parsed.data.url, (stage) => {
          write({ type: "stage", stage });
        });
        write({ type: "result", ...result });
      } catch {
        console.error("Add-by-link failed");
        write({
          type: "result",
          ok: false,
          error: "internal",
          message: "Something went wrong adding that link. Try again.",
        });
      }
      controller.close();
    },
  });
  return new Response(stream, {
    status: 200,
    headers: {
      "content-type": "application/x-ndjson; charset=utf-8",
      "cache-control": "no-store",
      "x-accel-buffering": "no",
      "x-content-type-options": "nosniff",
    },
  });
}

/** Watched sources for the signed-in user plus read-only summary of global curated feeds. */
export async function getSources(request: Request, services: Services): Promise<Response> {
  const { user, token } = await requireSession(request, services);
  const mine = services.store.forUser(user.id, token);
  const [watched, profile] = await Promise.all([mine.watchedSources(), mine.getProfile()]);
  const body: SourcesResponse = {
    watched,
    limit: MAX_WATCHED_SOURCES,
    globalSources: services.globalSources.filter(
      (source) => source.cityId === undefined || profile?.cityId === source.cityId,
    ),
  };
  return json(body);
}

const SOURCE_ERROR_STATUS: Record<AddSourceError, number> = {
  bad_url: 400,
  blocked_address: 400,
  too_many_redirects: 400,
  not_html: 400,
  too_large: 400,
  not_found: 400,
  single_event: 400,
  not_source: 400,
  not_onboarded: 409,
  limit_reached: 409,
  daily_cap: 429,
  budget: 429,
  fetch_failed: 502,
  llm_failed: 502,
  timeout: 504,
};

/** Adds a watched source for the signed-in user (SSRF-guarded, globally deduplicated). */
export async function postSource(request: Request, services: Services): Promise<Response> {
  const { user, token } = await requireSession(request, services);
  const parsed = fromUrlSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    const body: AddSourceResponse = {
      ok: false,
      error: "bad_url",
      message: "That doesn't look like a web link.",
    };
    return json(body, 400);
  }
  const mine = services.store.forUser(user.id, token);
  const result = await addWatchedSource(
    { ...services, safeHttp: services.safeHttp() },
    mine,
    parsed.data.url,
  );
  const body: AddSourceResponse = result;
  return json(body, result.ok ? 200 : SOURCE_ERROR_STATUS[result.error]);
}

/** Removes one of the signed-in user's watched sources (leaves other watchers untouched). */
export async function deleteSource(
  request: Request,
  services: Services,
  rawId: string,
): Promise<Response> {
  const { user, token } = await requireSession(request, services);
  const sourceId = eventIdFrom(rawId);
  if (sourceId === null) return json({ error: "not_found" }, 404);
  const removed = await services.store.forUser(user.id, token).removeUserSource(sourceId);
  if (!removed) return json({ error: "not_found" }, 404);
  const body: RemoveSourceResponse = { removed: true };
  return json(body);
}

function digestDeps(services: Services): DigestDeps | null {
  const { digest } = services;
  if ("error" in digest) {
    console.error(`digests unavailable: ${digest.error}`);
    return null;
  }
  return digest;
}

/** "Send digest now" in Settings (SPEC: for the demo), 3/hour per user, one at a time. */
export async function postDigestSendNow(request: Request, services: Services): Promise<Response> {
  const { user } = await requireSession(request, services);
  const deps = digestDeps(services);
  if (deps === null) return json({ error: "mail_unavailable" }, 503);
  const outcome = await sendDigestNow(deps, user.id, {
    email: user.email,
    // Live uses the configured APP_URL so an untrusted Host header cannot spoof email links;
    // replay uses the test request's origin so offline tests can follow the returned link.
    appUrl: services.replay === undefined ? deps.mail.appUrl : new URL(request.url).origin,
  });
  if (outcome.status === "busy" || outcome.status === "rate_limited")
    return json({ error: outcome.status }, 429);
  if (outcome.status === "failed") console.error("Manual digest failed");
  const body: DigestResponse = {
    status: outcome.status,
    count: "eventIds" in outcome ? outcome.eventIds.length : 0,
  };
  return json(body, outcome.status === "not_onboarded" ? 409 : 200);
}

function page(title: string, message: string, status: number, action = ""): Response {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${title} · Lineup</title></head>
<body style="margin:0;min-height:100vh;display:grid;place-items:center;background:linear-gradient(#fff,#ffe3d3 70%,#ffc9a4);color:#1a1a1e;font:16px/1.5 system-ui,sans-serif">
<main style="max-width:26rem;margin:16px;padding:32px;background:#fff;border-radius:16px;text-align:center"><p style="font:700 18px/1 system-ui,sans-serif;margin:0 0 24px">Lineup</p>
<h1 style="font:400 32px/1.15 Georgia,'Times New Roman',serif;margin:0 0 8px">${title}</h1><p style="margin:0 0 20px;color:#5d5d66">${message}</p>${action}
<a href="/onboarding" style="color:#1a1a1e;font-weight:600">Digest settings</a></main></body></html>`;
  return new Response(html, {
    status,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "x-frame-options": "DENY",
      "referrer-policy": "no-referrer",
      "content-security-policy":
        "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
    },
  });
}

/**
 * Unsubscribe without signing in: the link's HMAC token names the user. GET only shows a confirm
 * button, because mail scanners prefetch links; POST unsubscribes, from that button (answers a
 * page) or from the mail client's List-Unsubscribe-Post one-click (RFC 8058, answers JSON).
 */
export async function unsubscribe(request: Request, services: Services): Promise<Response> {
  const url = new URL(request.url);
  const isPost = request.method === "POST";
  const wantsPage = !isPost || (request.headers.get("accept") ?? "").includes("text/html");
  const deps = digestDeps(services);
  const token = url.searchParams.get("token") ?? "";
  const userId = deps === null ? null : verifyUnsubscribeToken(deps.mail.unsubscribeSecret, token);
  if (deps === null || userId === null) {
    return wantsPage
      ? page("This link doesn't work", "Turn digests off in Settings instead.", 400)
      : json({ error: "invalid_token" }, 400);
  }
  if (!isPost) {
    // The token is base64url + UUID, so it is safe inside the attribute as is.
    const action = `<form method="post" action="/api/unsubscribe?token=${encodeURIComponent(token)}" style="margin:0 0 20px"><button type="submit" style="font:600 16px/1 system-ui,sans-serif;background:#1a1a1e;color:#fff;border:0;border-radius:999px;padding:14px 22px;cursor:pointer">Unsubscribe</button></form>`;
    return page("Stop digest emails?", "Lineup will stop emailing you digests.", 200, action);
  }
  await services.store.setDigestFrequency(userId, "off");
  return wantsPage
    ? page(
        "You're unsubscribed",
        "Lineup won't email you digests any more. You can turn them back on in Settings.",
        200,
      )
    : json({ ok: true });
}

// Replay-only test endpoints (/api/__test/*): the router answers 404 for them in live mode.

export function replayOutbox(services: Services): Response {
  const replay = services.replay;
  if (replay === undefined) return json({ error: "not_found" }, 404);
  return json({ messages: replay.outbox.sent });
}

const replayAuthSchemas = {
  signup: z.object({
    email: z.string().max(200),
    password: z.string().max(200),
    redirectTo: z.string().max(500),
  }),
  signin: z.object({ email: z.string().max(200), password: z.string().max(200) }),
  resend: z.object({ email: z.string().max(200), redirectTo: z.string().max(500) }),
  recover: z.object({ email: z.string().max(200), redirectTo: z.string().max(500) }),
  verify: z.object({ token: z.string().max(200) }),
  password: z.object({ password: z.string().max(200) }),
};

export type ReplayAuthAction = keyof typeof replayAuthSchemas;

/** Replay stand-in for Supabase Auth's endpoints (sign-up, sign-in, email links, password). */
export async function replayAuth(
  request: Request,
  services: Services,
  action: ReplayAuthAction,
): Promise<Response> {
  const replay = services.replay;
  if (replay === undefined) return json({ error: "not_found" }, 404);
  const body = await readJson(request);
  const fake = replay.auth;
  try {
    switch (action) {
      case "signup": {
        const input = replayAuthSchemas.signup.parse(body);
        fake.signUp(input.email, input.password, input.redirectTo);
        return json({ status: "check-email" });
      }
      case "signin": {
        const input = replayAuthSchemas.signin.parse(body);
        return json(fake.signIn(input.email, input.password));
      }
      case "resend": {
        const input = replayAuthSchemas.resend.parse(body);
        fake.resendConfirmation(input.email, input.redirectTo);
        return json({ ok: true });
      }
      case "recover": {
        const input = replayAuthSchemas.recover.parse(body);
        fake.requestPasswordReset(input.email, input.redirectTo);
        return json({ ok: true });
      }
      case "verify":
        return json(fake.verifyLink(replayAuthSchemas.verify.parse(body).token));
      case "password": {
        const token = bearerToken(request);
        if (token === null) return json({ error: "unauthorized" }, 401);
        fake.updatePassword(token, replayAuthSchemas.password.parse(body).password);
        return json({ ok: true });
      }
    }
  } catch (error) {
    if (error instanceof AuthError) return json({ error: error.code }, 400);
    if (error instanceof z.ZodError) return json({ error: "invalid_request" }, 400);
    throw error;
  }
}

export function replayAuthMail(services: Services): Response {
  const replay = services.replay;
  if (replay === undefined) return json({ error: "not_found" }, 404);
  return json({ messages: replay.auth.mail });
}

export async function replayActivity(services: Services): Promise<Response> {
  const replay = services.replay;
  if (replay === undefined) return json({ error: "not_found" }, 404);
  return json({ activity: await replay.store.activitySince("0000-01-01") });
}

export function replayLlmCalls(services: Services): Response {
  const replay = services.replay;
  if (replay === undefined) return json({ error: "not_found" }, 404);
  return json({
    calls: replay.store.llmCalls.map((call) => ({
      purpose: call.purpose,
      url: call.url,
      model: call.model,
      outcome: call.outcome,
      userId: call.userId,
    })),
  });
}
