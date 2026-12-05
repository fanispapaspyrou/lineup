import type { IncomingMessage, ServerResponse } from "node:http";
import { loadEnv, type Connect, type Plugin, type ViteDevServer } from "vite";
import type { contextFromEnv as ContextFromEnv, handleApi as HandleApi } from "./router.js";

interface RouterModule {
  handleApi: typeof HandleApi;
  contextFromEnv: typeof ContextFromEnv;
}

async function readBody(req: IncomingMessage): Promise<Buffer | undefined> {
  if (req.method === "GET" || req.method === "HEAD") return undefined;
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks);
}

async function toRequest(req: IncomingMessage): Promise<Request> {
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (Array.isArray(value)) for (const item of value) headers.append(key, item);
    else if (value !== undefined) headers.set(key, value);
  }
  const body = await readBody(req);
  return new Request(`http://${req.headers.host ?? "localhost"}${req.url ?? "/"}`, {
    method: req.method ?? "GET",
    headers,
    ...(body === undefined ? {} : { body: new Uint8Array(body) }),
  });
}

async function send(res: ServerResponse, response: Response): Promise<void> {
  res.statusCode = response.status;
  response.headers.forEach((value, key) => {
    if (key !== "set-cookie") res.setHeader(key, value);
  });
  const cookies = response.headers.getSetCookie();
  if (cookies.length > 0) res.setHeader("set-cookie", cookies);
  // Streamed, so add-by-link's progress lines reach the browser as they are written.
  if (response.body === null) {
    res.end();
    return;
  }
  res.flushHeaders();
  const reader = response.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    res.write(value);
  }
  res.end();
}

function middleware(load: () => Promise<RouterModule>): Connect.NextHandleFunction {
  return (req, res, next) => {
    if (req.url?.startsWith("/api/") !== true) {
      next();
      return;
    }
    void (async () => {
      try {
        const router = await load();
        const response = await router.handleApi(
          await toRequest(req),
          router.contextFromEnv(process.env),
        );
        await send(res, response);
      } catch (error) {
        next(error);
      }
    })();
  };
}

/**
 * Serves /api/* from server/api/router.ts in `vite dev` and `vite preview`, so dev and E2E need no
 * Vercel CLI. Before that it copies .env / .env.local into process.env (shell values win): Vite
 * only exposes them to the browser bundle, never to server code.
 */
export function apiPlugin(): Plugin {
  return {
    name: "lineup-api",
    config(_config, { mode }) {
      for (const [key, value] of Object.entries(loadEnv(mode, process.cwd(), ""))) {
        process.env[key] ??= value;
      }
    },
    configureServer(server: ViteDevServer) {
      // Loaded per request so edits to server code apply without restarting Vite.
      server.middlewares.use(
        middleware(
          async () => (await server.ssrLoadModule("/server/api/router.ts")) as RouterModule,
        ),
      );
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware(() => import("./router.js")));
    },
  };
}
