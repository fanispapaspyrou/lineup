import { z } from "zod";
import type {
  EventStatusResponse,
  FeedEvent,
  FeedResponse,
  MeResponse,
  ScoreResponse,
} from "../../src/shared/api.js";
import { cityById } from "../../src/shared/cities.js";
import { profileInputSchema } from "../../src/shared/profile.js";
import { AuthError, bearerToken, type AuthUser } from "../auth/auth.js";
import { buildFeed, type FeedItem } from "../scoring/feed.js";
import { profileHash } from "../scoring/match.js";
import { scoreUser } from "../scoring/score-user.js";
import type { Services } from "./services.js";

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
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

async function readJson(request: Request): Promise<unknown> {
  const text = await request.text();
  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES)
    throw new HttpError(413, { error: "too_large" });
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
  return { user, token };
}

export async function getMe(request: Request, services: Services): Promise<Response> {
  const { user, token } = await requireSession(request, services);
  const profile = await services.store.forUser(user.id, token).getProfile();
  const body: MeResponse = {
    user,
    profile:
      profile === null
        ? null
        : {
            displayName: profile.displayName,
            cityId: profile.cityId,
            formats: profile.formats,
            interests: profile.interests,
            goals: profile.goals,
            socialUrl: profile.socialUrl,
            showGoing: profile.showGoing,
            digestFrequency: profile.digestFrequency,
            profileHash: profile.profileHash,
            onboardedAt: profile.onboardedAt,
          },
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
  if (input.cityId !== null && cityById(input.cityId) === undefined)
    return json({ error: "invalid_profile", fields: { cityId: "Unknown city" } }, 400);
  const profile = await services.store
    .forUser(user.id, token)
    .saveProfile(input, profileHash(input), services.now());
  return json({ profile });
}

/** Background scoring of the top 50 unscored candidates; a no-op while scores are fresh. */
export async function postScore(request: Request, services: Services): Promise<Response> {
  const { user } = await requireSession(request, services);
  const result = await scoreUser(services, user.id);
  const body: ScoreResponse = {
    status: result.status,
    llmScored: result.llmScored,
    heuristic: result.heuristic,
  };
  return json(body, result.status === "not_onboarded" ? 409 : 200);
}

const feedQuerySchema = z.object({
  view: z.enum(["all", "saved", "going", "dismissed"]).catch("all"),
  min: z.coerce.number().int().min(0).max(10).catch(0),
  type: z
    .string()
    .regex(/^[a-z_]{1,30}$/)
    .nullable()
    .catch(null),
  format: z.enum(["online", "local", "travel"]).nullable().catch(null),
});

function toFeedEvent(item: FeedItem): FeedEvent {
  const { event } = item;
  return {
    id: event.id,
    title: event.title,
    type: event.type,
    organiser: event.organiser,
    url: event.canonicalUrl,
    registerUrl: event.registerUrl,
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
    summary: event.summary,
    tags: event.tags,
    unverifiedFields: event.unverifiedFields,
    tier: item.tier,
    score: item.score,
    reason: item.reason,
    scoreSource: item.source,
    status: item.status,
  };
}

export async function getFeed(request: Request, services: Services): Promise<Response> {
  const { user, token } = await requireSession(request, services);
  const params = new URL(request.url).searchParams;
  const query = feedQuerySchema.parse({
    view: params.get("view") ?? undefined,
    min: params.get("min") ?? undefined,
    type: params.get("type"),
    format: params.get("format"),
  });
  const mine = services.store.forUser(user.id, token);
  const now = services.now();
  const [profile, events, statuses, scores] = await Promise.all([
    mine.getProfile(),
    mine.readyEvents(now),
    mine.statuses(),
    mine.scores(),
  ]);
  if (profile === null) return json({ error: "not_onboarded" }, 409);
  const feed = buildFeed(profile, events, statuses, scores, now, query);
  const body: FeedResponse = {
    events: feed.items.map(toFeedEvent),
    scoringPending: feed.scoringPending,
  };
  return json(body);
}

const statusBodySchema = z.object({
  status: z.enum(["saved", "going", "dismissed"]).nullable(),
});

/** Save / Going / Dismiss on one event; null clears it (the action toggles off). */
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

// Replay-only test endpoints (/api/__test/*): the router answers 404 for them in live mode.

const credentialsSchema = z.object({ email: z.string().max(200), password: z.string().max(200) });

export async function replayAuth(
  request: Request,
  services: Services,
  action: "signup" | "signin",
): Promise<Response> {
  const replay = services.replay;
  if (replay === undefined) return json({ error: "not_found" }, 404);
  const parsed = credentialsSchema.safeParse(await readJson(request));
  if (!parsed.success) return json({ error: "invalid_credentials" }, 400);
  try {
    const { email, password } = parsed.data;
    const session =
      action === "signup"
        ? replay.auth.signUp(email, password)
        : replay.auth.signIn(email, password);
    return json(session);
  } catch (error) {
    if (error instanceof AuthError) return json({ error: error.code }, 400);
    throw error;
  }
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
