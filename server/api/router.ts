import {
  deleteSource,
  getFeed,
  getEventGoers,
  getMe,
  getSources,
  httpErrorResponse,
  json,
  postClearDismissed,
  postEventFromUrl,
  postDigestSendNow,
  postEventStatus,
  postRecommendations,
  postScore,
  postSource,
  putMe,
  replayActivity,
  replayAuth,
  replayAuthMail,
  replayLlmCalls,
  replayOutbox,
  unsubscribe,
} from "./handlers.js";
import {
  createLiveServices,
  createReplayServices,
  lazyServices,
  type Services,
} from "./services.js";

export { json };

/**
 * Framework-free API router: Web Request in, Web Response out (SPEC "Architecture decisions").
 * Vercel runs it from api/[...route].ts; dev and E2E mount it as Vite middleware (vite-plugin.ts).
 */

export type Mode = "live" | "replay";

export interface ApiContext {
  /** replay = offline fakes for every external service (E2E, offline dev). */
  mode: Mode;
  /** Built on first use, once per process. */
  services: () => Promise<Services>;
}

type Params = Record<string, string>;
type Handler = (request: Request, ctx: ApiContext, params: Params) => Response | Promise<Response>;

interface Route {
  method: string;
  /** Path segments after /api; ":name" captures a segment. */
  segments: string[];
  handler: Handler;
}

const routes: Route[] = [];

function route(method: string, path: string, handler: Handler): void {
  routes.push({ method, segments: path.split("/").filter(Boolean), handler });
}

/** A malformed percent-escape ("%E0") is a bad path, not a crash. */
function safeDecode(segment: string): string | null {
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
}

function match(segments: string[], pathSegments: string[]): Params | null {
  if (segments.length !== pathSegments.length) return null;
  const params: Params = {};
  for (const [index, segment] of segments.entries()) {
    const actual = pathSegments[index];
    if (actual === undefined) return null;
    if (segment.startsWith(":")) {
      const decoded = safeDecode(actual);
      if (decoded === null) return null;
      params[segment.slice(1)] = decoded;
    } else if (segment !== actual) return null;
  }
  return params;
}

route("GET", "/health", (_request, ctx) => json({ ok: true, mode: ctx.mode }));
route("GET", "/me", async (request, ctx) => getMe(request, await ctx.services()));
route("PUT", "/me", async (request, ctx) => putMe(request, await ctx.services()));
route("POST", "/recommendations", async (request, ctx) =>
  postRecommendations(request, await ctx.services()),
);
route("POST", "/score", async (request, ctx) => postScore(request, await ctx.services()));
route("GET", "/feed", async (request, ctx) => getFeed(request, await ctx.services()));
route("POST", "/events/dismissed/clear", async (request, ctx) =>
  postClearDismissed(request, await ctx.services()),
);
route("POST", "/events/:id/status", async (request, ctx, params) =>
  postEventStatus(request, await ctx.services(), params.id ?? ""),
);
route("POST", "/events/from-url", async (request, ctx) =>
  postEventFromUrl(request, await ctx.services()),
);
route("GET", "/events/:id/goers", async (request, ctx, params) =>
  getEventGoers(request, await ctx.services(), params.id ?? ""),
);
route("GET", "/sources", async (request, ctx) => getSources(request, await ctx.services()));
route("POST", "/sources", async (request, ctx) => postSource(request, await ctx.services()));
route("DELETE", "/sources/:id", async (request, ctx, params) =>
  deleteSource(request, await ctx.services(), params.id ?? ""),
);
route("POST", "/digest/send-now", async (request, ctx) =>
  postDigestSendNow(request, await ctx.services()),
);
route("GET", "/unsubscribe", async (request, ctx) => unsubscribe(request, await ctx.services()));
route("POST", "/unsubscribe", async (request, ctx) => unsubscribe(request, await ctx.services()));

// Replay-only test endpoints: 404 in live mode, before any service is built.
function replayOnly(handler: Handler): Handler {
  return (request, ctx, params) =>
    ctx.mode === "replay" ? handler(request, ctx, params) : json({ error: "not_found" }, 404);
}
for (const action of ["signup", "signin", "resend", "recover", "verify", "password"] as const) {
  route(
    "POST",
    `/__test/auth/${action}`,
    replayOnly(async (request, ctx) => replayAuth(request, await ctx.services(), action)),
  );
}
route(
  "GET",
  "/__test/auth/mail",
  replayOnly(async (_request, ctx) => replayAuthMail(await ctx.services())),
);
route(
  "GET",
  "/__test/activity",
  replayOnly(async (_request, ctx) => replayActivity(await ctx.services())),
);
route(
  "GET",
  "/__test/llm-calls",
  replayOnly(async (_request, ctx) => replayLlmCalls(await ctx.services())),
);

route(
  "GET",
  "/__test/outbox",
  replayOnly(async (_request, ctx) => replayOutbox(await ctx.services())),
);

export function modeFromEnv(env: Record<string, string | undefined>): Mode {
  return env.LINEUP_MODE === "replay" ? "replay" : "live";
}

const cachedServices = new Map<Mode, () => Promise<Services>>();

/** The context for this process: one set of services per mode, built on first use. */
export function contextFromEnv(env: NodeJS.ProcessEnv): ApiContext {
  const mode = modeFromEnv(env);
  let services = cachedServices.get(mode);
  if (services === undefined) {
    services = lazyServices(() =>
      mode === "replay" ? createReplayServices() : createLiveServices(env),
    );
    cachedServices.set(mode, services);
  }
  return { mode, services };
}

export async function handleApi(request: Request, ctx: ApiContext): Promise<Response> {
  const url = new URL(request.url);
  if (!url.pathname.startsWith("/api/")) return json({ error: "not_found" }, 404);
  const pathSegments = url.pathname.slice("/api".length).split("/").filter(Boolean);

  let pathMatched = false;
  for (const candidate of routes) {
    const params = match(candidate.segments, pathSegments);
    if (params === null) continue;
    pathMatched = true;
    const method = request.method === "HEAD" ? "GET" : request.method;
    if (candidate.method !== method) continue;
    try {
      return await candidate.handler(request, ctx, params);
    } catch (error) {
      const handled = httpErrorResponse(error);
      if (handled !== null) return handled;
      console.error(`api ${request.method} ${url.pathname}:`, error);
      return json({ error: "internal" }, 500);
    }
  }
  return pathMatched
    ? json({ error: "method_not_allowed" }, 405)
    : json({ error: "not_found" }, 404);
}
