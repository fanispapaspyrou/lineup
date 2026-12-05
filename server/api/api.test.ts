import { describe, expect, it } from "vitest";
import type { FeedResponse, MeResponse } from "../../src/shared/api.js";
import { handleApi, type ApiContext } from "./router.js";
import { createReplayServices, lazyServices } from "./services.js";

/** A fresh replay app per test: seeded events a–f, recorded scoring, offline auth. */
function replayContext(): ApiContext {
  return { mode: "replay", services: lazyServices(() => createReplayServices()) };
}

async function call(
  ctx: ApiContext,
  method: string,
  path: string,
  options: { token?: string; body?: unknown } = {},
): Promise<{ status: number; body: unknown }> {
  const headers = new Headers({ "content-type": "application/json" });
  if (options.token !== undefined) headers.set("authorization", `Bearer ${options.token}`);
  const response = await handleApi(
    new Request(`http://x/api${path}`, {
      method,
      headers,
      ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
    }),
    ctx,
  );
  return { status: response.status, body: await response.json() };
}

async function signUp(ctx: ApiContext, email: string): Promise<string> {
  const { status, body } = await call(ctx, "POST", "/__test/auth/signup", {
    body: { email, password: "correct-horse" },
  });
  expect(status).toBe(200);
  return (body as { accessToken: string }).accessToken;
}

const alex = {
  displayName: "Alex",
  cityId: "athens",
  formats: ["local", "online"],
  interests: ["AI", "robotics"],
  goals: "Win a robotics competition this year",
  socialUrl: "https://github.com/alex",
  showGoing: true,
  digestFrequency: "weekly",
};

const titles = (feed: unknown): string[] =>
  (feed as FeedResponse).events.map((event) => event.title);

describe("API in replay mode", () => {
  it("rejects requests without a valid token", async () => {
    const ctx = replayContext();
    expect((await call(ctx, "GET", "/me")).status).toBe(401);
    expect((await call(ctx, "GET", "/feed", { token: "forged" })).status).toBe(401);
    expect((await call(ctx, "POST", "/score", { token: "forged" })).status).toBe(401);
  });

  it("signs up, onboards and scores the acceptance profile (SPEC E2E steps 2–3)", async () => {
    const ctx = replayContext();
    const token = await signUp(ctx, "alex@example.test");

    const before = await call(ctx, "GET", "/me", { token });
    expect((before.body as MeResponse).profile).toBeNull();
    expect((await call(ctx, "GET", "/feed", { token })).status).toBe(409);

    const saved = await call(ctx, "PUT", "/me", { token, body: alex });
    expect(saved.status).toBe(200);
    const me = (await call(ctx, "GET", "/me", { token })).body as MeResponse;
    expect(me.profile).toMatchObject({ cityId: "athens", interests: ["ai", "robotics"] });

    // PUT /me never calls the LLM; the feed shows heuristic order at once.
    const quick = await call(ctx, "GET", "/feed", { token });
    expect((quick.body as FeedResponse).scoringPending).toBe(true);
    expect(titles(quick.body)).toEqual([
      "Athens Autonomous Robotics Competition",
      "Athens AI Meetup: Agents in Production",
      "Global Online AI Hackathon",
      "Product Design Systems Meetup (Online)",
    ]);
    const services = await ctx.services();
    expect(services.replay?.store.llmCalls).toHaveLength(0);

    const scored = await call(ctx, "POST", "/score", { token });
    expect(scored.body).toEqual({ status: "scored", llmScored: 4, heuristic: 0 });
    const feed = (await call(ctx, "GET", "/feed", { token })).body as FeedResponse;
    expect(feed.scoringPending).toBe(false);
    expect(feed.events.map((event) => [event.title, event.score])).toEqual([
      ["Global Online AI Hackathon", 9],
      ["Athens Autonomous Robotics Competition", 8],
      ["Athens AI Meetup: Agents in Production", 6],
      ["Product Design Systems Meetup (Online)", 3],
    ]);
    expect(feed.events[0]?.reason).toContain("48-hour");
    expect(feed.events[1]?.accessType).toBe("application");
    expect(feed.events[1]?.applyDeadline).toMatch(/^2027-/);
    expect(feed.events[1]?.resultsDate).toMatch(/^2027-/);

    // Idempotent: a repeat call while scores are fresh makes no LLM call.
    expect((await call(ctx, "POST", "/score", { token })).body).toMatchObject({ status: "fresh" });
    const calls = await call(ctx, "GET", "/__test/llm-calls");
    expect((calls.body as { calls: unknown[] }).calls).toHaveLength(1);

    const top = await call(ctx, "GET", "/feed?min=8", { token });
    expect(titles(top.body)).toEqual([
      "Global Online AI Hackathon",
      "Athens Autonomous Robotics Competition",
    ]);
  });

  it("saves, filters and clears Save / Going / Dismiss (SPEC E2E step 8)", async () => {
    const ctx = replayContext();
    const token = await signUp(ctx, "alex@example.test");
    await call(ctx, "PUT", "/me", { token, body: alex });
    const feed = (await call(ctx, "GET", "/feed", { token })).body as FeedResponse;
    const design = feed.events.find((event) => event.title.startsWith("Product Design"));
    const robotics = feed.events.find((event) => event.title.startsWith("Athens Autonomous"));
    if (design === undefined || robotics === undefined) throw new Error("seed changed");

    const path = (id: number) => `/events/${String(id)}/status`;
    expect(
      (await call(ctx, "POST", path(design.id), { token, body: { status: "dismissed" } })).body,
    ).toEqual({ eventId: design.id, status: "dismissed" });
    await call(ctx, "POST", path(robotics.id), { token, body: { status: "going" } });

    const all = await call(ctx, "GET", "/feed", { token });
    expect(titles(all.body)).not.toContain(design.title);
    expect(titles((await call(ctx, "GET", "/feed?view=dismissed", { token })).body)).toEqual([
      design.title,
    ]);
    const going = (await call(ctx, "GET", "/feed?view=going", { token })).body as FeedResponse;
    expect(going.events.map((event) => [event.title, event.status])).toEqual([
      [robotics.title, "going"],
    ]);

    await call(ctx, "POST", path(design.id), { token, body: { status: null } });
    expect(titles((await call(ctx, "GET", "/feed", { token })).body)).toContain(design.title);

    expect(
      (await call(ctx, "POST", path(design.id), { token, body: { status: "maybe" } })).status,
    ).toBe(400);
    expect(
      (await call(ctx, "POST", "/events/999999/status", { token, body: { status: "saved" } }))
        .status,
    ).toBe(404);
    expect(
      (await call(ctx, "POST", "/events/abc/status", { token, body: { status: "saved" } })).status,
    ).toBe(404);
    expect(
      (await call(ctx, "POST", path(design.id), { token: "forged", body: { status: "saved" } }))
        .status,
    ).toBe(401);
  });

  it("validates the profile", async () => {
    const ctx = replayContext();
    const token = await signUp(ctx, "sam@example.test");
    const bad = await call(ctx, "PUT", "/me", {
      token,
      body: { ...alex, cityId: "atlantis", socialUrl: "http://insecure.example" },
    });
    expect(bad.status).toBe(400);
    expect(bad.body).toMatchObject({ error: "invalid_profile" });
    expect((bad.body as { fields: Record<string, string> }).fields.socialUrl).toBe(
      "Use an https:// link",
    );
    const city = await call(ctx, "PUT", "/me", { token, body: { ...alex, cityId: "atlantis" } });
    expect(city.body).toEqual({ error: "invalid_profile", fields: { cityId: "Unknown city" } });
    expect((await call(ctx, "PUT", "/me", { token, body: { ...alex, extra: 1 } })).status).toBe(
      400,
    );
  });

  it("refuses duplicate sign-ups and wrong passwords", async () => {
    const ctx = replayContext();
    await signUp(ctx, "alex@example.test");
    const again = await call(ctx, "POST", "/__test/auth/signup", {
      body: { email: "Alex@example.test", password: "correct-horse" },
    });
    expect(again.body).toEqual({ error: "email_taken" });
    const wrong = await call(ctx, "POST", "/__test/auth/signin", {
      body: { email: "alex@example.test", password: "nope-nope" },
    });
    expect(wrong.body).toEqual({ error: "invalid_credentials" });
  });
});

describe("API in live mode", () => {
  it("hides the replay-only test endpoints without building services", async () => {
    const ctx: ApiContext = {
      mode: "live",
      services: () => Promise.reject(new Error("must not be built")),
    };
    expect((await call(ctx, "POST", "/__test/auth/signup", { body: {} })).status).toBe(404);
    expect((await call(ctx, "GET", "/__test/llm-calls")).status).toBe(404);
  });
});
