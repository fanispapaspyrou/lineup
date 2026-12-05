/**
 * Framework-free API router: Web Request in, Web Response out (SPEC "Architecture decisions").
 * Vercel runs it from api/[...route].ts; dev and E2E mount it as Vite middleware (vite-plugin.ts).
 */

export type Mode = "live" | "replay";

export interface ApiContext {
  /** replay = offline fakes for every external service (E2E, offline dev). */
  mode: Mode;
}

type Params = Record<string, string>;
type Handler = (request: Request, ctx: ApiContext, params: Params) => Response | Promise<Response>;

interface Route {
  method: string;
  /** Path segments after /api; ":name" captures a segment. */
  segments: string[];
  handler: Handler;
}

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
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

export function modeFromEnv(env: Record<string, string | undefined>): Mode {
  return env.LINEUP_MODE === "replay" ? "replay" : "live";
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
      console.error(`api ${request.method} ${url.pathname}:`, error);
      return json({ error: "internal" }, 500);
    }
  }
  return pathMatched
    ? json({ error: "method_not_allowed" }, 405)
    : json({ error: "not_found" }, 404);
}
