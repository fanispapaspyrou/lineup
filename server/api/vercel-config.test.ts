import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Vercel only matched one-segment /api paths to api/[...route].ts, so /api/events/1/status got
// Vercel's own 404 in production while dev (Vite middleware) worked. The rewrite must stay first.
interface VercelConfig {
  functions: Record<string, { maxDuration: number }>;
  redirects: {
    source: string;
    has: { type: string; value: string }[];
    destination: string;
    permanent: boolean;
  }[];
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

  it("moves the whole vercel.app alias, homepage included, to the canonical host", () => {
    const alias = [{ type: "host", value: "lineup-murex-eta.vercel.app" }];
    // The catch-all alone left "/" serving a duplicate homepage on the alias.
    expect(config.redirects).toEqual([
      { source: "/", has: alias, destination: "https://www.meetlineup.app/", permanent: true },
      {
        source: "/:path*",
        has: alias,
        destination: "https://www.meetlineup.app/:path*",
        permanent: true,
      },
    ]);
  });

  it("only proxies the two analytics capture endpoints", () => {
    expect(config.rewrites.filter(({ source }) => source.startsWith("/ingest"))).toEqual(
      ["eu", "us"].map((region) => ({
        source: `/ingest/${region}`,
        destination: `https://${region}.i.posthog.com/i/v1/analytics/events`,
      })),
    );
  });

  it("keeps the empty app-shell fallback off /api", () => {
    expect(config.rewrites.at(-1)).toEqual({
      source: "/:page(app|onboarding|sources|signin|signup|forgot-password|reset-password)",
      destination: "/app-shell.html",
    });
  });

  it("never lets a CDN or browser hold an old service worker", () => {
    for (const file of ["/sw.js", "/registerSW.js", "/manifest.webmanifest"]) {
      const rule = config.headers.find((entry) => entry.source === file);
      expect(rule?.headers).toContainEqual({ key: "Cache-Control", value: "no-cache" });
    }
  });

  it("sets clickjacking, MIME-sniffing, referrer and CSP security headers", () => {
    const global = config.headers.find((entry) => entry.source === "/(.*)");
    expect(global?.headers).toContainEqual({ key: "X-Content-Type-Options", value: "nosniff" });
    expect(global?.headers).toContainEqual({ key: "X-Frame-Options", value: "DENY" });
    expect(global?.headers).toContainEqual({
      key: "Referrer-Policy",
      value: "strict-origin",
    });

    const spa = config.headers.find((entry) => entry.source === "/((?!api/).*)");
    const csp = spa?.headers.find((header) => header.key === "Content-Security-Policy")?.value;
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'none'");
    expect(csp).toContain("script-src-attr 'none'");

    const unsub = config.headers.find((entry) => entry.source === "/api/unsubscribe");
    expect(unsub?.headers).toContainEqual({ key: "Referrer-Policy", value: "no-referrer" });
  });
});
