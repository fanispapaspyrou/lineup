import { describe, expect, it } from "vitest";
import { handleApi, modeFromEnv } from "./router.js";

const ctx = {
  mode: "replay" as const,
  services: () => Promise.reject(new Error("health needs no services")),
};

describe("handleApi", () => {
  it("answers /api/health with the mode", async () => {
    const response = await handleApi(new Request("http://x/api/health"), ctx);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, mode: "replay" });
  });

  it("returns 404 for unknown paths and 405 for a wrong method", async () => {
    expect((await handleApi(new Request("http://x/api/nope"), ctx)).status).toBe(404);
    const post = new Request("http://x/api/health", { method: "POST" });
    expect((await handleApi(post, ctx)).status).toBe(405);
  });

  it("only enters replay mode when asked", () => {
    expect(modeFromEnv({ LINEUP_MODE: "replay" })).toBe("replay");
    expect(modeFromEnv({})).toBe("live");
    for (const VERCEL_ENV of ["preview", "production"]) {
      expect(modeFromEnv({ LINEUP_MODE: "replay", VERCEL_ENV })).toBe("live");
    }
    expect(modeFromEnv({ LINEUP_MODE: "replay", VERCEL: "1" })).toBe("live");
  });
});

describe("handleApi edge cases", () => {
  it("serves HEAD from GET routes", async () => {
    const head = new Request("http://x/api/health", { method: "HEAD" });
    expect((await handleApi(head, ctx)).status).toBe(200);
  });

  it("treats a malformed percent-escape as not found instead of throwing", async () => {
    await expect(handleApi(new Request("http://x/api/%E0"), ctx)).resolves.toHaveProperty(
      "status",
      404,
    );
  });
});
