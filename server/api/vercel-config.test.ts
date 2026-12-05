import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Vercel only matched one-segment /api paths to api/[...route].ts, so /api/events/1/status got
// Vercel's own 404 in production while dev (Vite middleware) worked. The rewrite must stay first.
interface VercelConfig {
  functions: Record<string, { maxDuration: number }>;
  rewrites: { source: string; destination: string }[];
  headers: { source: string; headers: { key: string; value: string }[] }[];
}

const config = JSON.parse(readFileSync("vercel.json", "utf8")) as VercelConfig;

describe("vercel.json", () => {
  it("sends every /api path, at any depth, to the one catch-all function", () => {
    expect(config.rewrites[0]).toEqual({ source: "/api/:path*", destination: "/api/[...route]" });
    expect(Object.keys(config.functions)).toEqual(["api/[...route].ts"]);
    expect(config.functions["api/[...route].ts"]?.maxDuration).toBe(60);
  });

  it("keeps the SPA fallback off /api", () => {
    expect(config.rewrites.at(-1)).toEqual({
      source: "/((?!api/).*)",
      destination: "/index.html",
    });
  });

  it("never lets a CDN or browser hold an old service worker", () => {
    for (const file of ["/sw.js", "/registerSW.js", "/manifest.webmanifest"]) {
      const rule = config.headers.find((entry) => entry.source === file);
      expect(rule?.headers).toContainEqual({ key: "Cache-Control", value: "no-cache" });
    }
  });
});
