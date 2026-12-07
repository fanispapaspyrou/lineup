import { describe, expect, it } from "vitest";
import type { DigestResponse, FeedResponse, MeResponse } from "../../src/shared/api.js";
import type { MailMessage } from "../digest/mailer.js";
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

    // PUT /me never calls the LLM; unscored scout events stay hidden until POST /score finishes.
    const quick = await call(ctx, "GET", "/feed", { token });
    expect((quick.body as FeedResponse).scoringPending).toBe(true);
    expect((quick.body as FeedResponse).scoringState).toBe("pending");
    expect((quick.body as FeedResponse).unscoredCount).toBe(4);
    expect(titles(quick.body)).toEqual([]);
    const services = await ctx.services();
    expect(services.replay?.store.llmCalls).toHaveLength(0);

    const scored = await call(ctx, "POST", "/score", { token });
    expect(scored.body).toEqual({ status: "scored", llmScored: 4, heuristic: 0 });
    const feed = (await call(ctx, "GET", "/feed", { token })).body as FeedResponse;
    expect(feed.scoringPending).toBe(false);
    expect(feed.scoringState).toBe("ready");
    expect(feed.unscoredCount).toBe(0);
    expect(feed.events.map((event) => [event.title, event.score])).toEqual([
      ["Global Online AI Hackathon", 9],
      ["Athens Autonomous Robotics Competition", 8],
      ["Athens AI Meetup: Agents in Production", 6],
      ["Product Design Systems Meetup (Online)", 2],
    ]);
    expect(feed.events[0]?.scoreParts).toEqual({
      fit: 3,
      payoff: 2,
      handsOn: 2,
      logistics: 2,
      eligible: true,
    });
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
    await call(ctx, "POST", "/score", { token });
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

    // Permanently removing a dismissed event hides it from both For you and Dismissed.
    await call(ctx, "POST", path(design.id), { token, body: { status: "dismissed" } });
    expect((await call(ctx, "POST", "/events/dismissed/clear", { token })).body).toEqual({
      cleared: 1,
    });
    expect(titles((await call(ctx, "GET", "/feed?view=dismissed", { token })).body)).toEqual([]);
    expect(titles((await call(ctx, "GET", "/feed", { token })).body)).not.toContain(design.title);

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
    expect((await call(ctx, "PUT", "/me", { token, body: { ...alex, age: 8 } })).status).toBe(400);
    expect((await call(ctx, "PUT", "/me", { token, body: { ...alex, age: 18 } })).status).toBe(200);
  });

  it("blocks new uncached scoring edits once the daily scoring cap is reached, while allowing non-scoring edits", async () => {
    const ctx = replayContext();
    const token = await signUp(ctx, "cap@example.test");
    await call(ctx, "PUT", "/me", { token, body: alex });
    await call(ctx, "POST", "/score", { token });
    const services = await ctx.services();
    const userId = ((await call(ctx, "GET", "/me", { token })).body as MeResponse).user.id;
    for (let index = 0; index < 25; index++) {
      await services.store.recordLlmCall({
        runId: null,
        userId,
        purpose: "score",
        url: `x/${String(index)}`,
        model: "claude-haiku-5-5",
        outcome: "ok",
        inputTokens: 1,
        outputTokens: 1,
        costUsd: 0,
        at: services.now(),
      });
    }
    expect(((await call(ctx, "GET", "/me", { token })).body as MeResponse).scoringCapped).toBe(
      true,
    );
    // Changing displayName (non-scoring) still succeeds.
    expect(
      (await call(ctx, "PUT", "/me", { token, body: { ...alex, displayName: "Alex P" } })).status,
    ).toBe(200);
    // Changing goals to a brand-new uncached hash returns 429.
    const blocked = await call(ctx, "PUT", "/me", {
      token,
      body: { ...alex, goals: "Something brand new" },
    });
    expect(blocked.status).toBe(429);
    expect(blocked.body).toMatchObject({ error: "scoring_cap_reached" });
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
    expect((await call(ctx, "GET", "/__test/outbox")).status).toBe(404);
  });
});

describe("digests in replay mode (SPEC E2E step 9)", () => {
  async function onboarded(ctx: ApiContext, email: string): Promise<string> {
    const token = await signUp(ctx, email);
    expect((await call(ctx, "PUT", "/me", { token, body: alex })).status).toBe(200);
    expect((await call(ctx, "POST", "/score", { token })).status).toBe(200);
    return token;
  }

  const outbox = async (ctx: ApiContext): Promise<MailMessage[]> =>
    ((await call(ctx, "GET", "/__test/outbox")).body as { messages: MailMessage[] }).messages;

  it("sends the 8+ matches now, once, and unsubscribes by link without signing in", async () => {
    const ctx = replayContext();
    expect((await call(ctx, "POST", "/digest/send-now")).status).toBe(401);
    const token = await onboarded(ctx, "alex@example.test");

    const sent = await call(ctx, "POST", "/digest/send-now", { token });
    expect(sent).toEqual({ status: 200, body: { status: "sent", count: 2 } });
    const [message, ...rest] = await outbox(ctx);
    expect(rest).toHaveLength(0);
    expect(message?.to).toBe("alex@example.test");
    expect(message?.html).toContain("Global Online AI Hackathon");
    expect(message?.html).toContain("Athens Autonomous Robotics Competition");
    expect(message?.html).not.toContain("Athens AI Meetup");
    expect(message?.html).not.toContain("Product Design Systems Meetup");

    // Nothing new the second time: the same events never arrive twice.
    const again = (await call(ctx, "POST", "/digest/send-now", { token })).body as DigestResponse;
    expect(again).toEqual({ status: "empty", count: 0 });

    const link = message?.headers["List-Unsubscribe"]?.slice(1, -1) ?? "";
    const url = new URL(link);
    expect(url.origin).toBe("http://x");
    const forged = await handleApi(new Request(`${url.origin}/api/unsubscribe?token=nope`), ctx);
    expect(forged.status).toBe(400);
    // GET only asks: mail scanners prefetch links, and that must not unsubscribe anyone.
    const confirm = await handleApi(new Request(link), ctx);
    expect(confirm.status).toBe(200);
    expect(confirm.headers.get("x-frame-options")).toBe("DENY");
    expect(confirm.headers.get("referrer-policy")).toBe("no-referrer");
    expect(confirm.headers.get("x-content-type-options")).toBe("nosniff");
    expect(confirm.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
    expect(await confirm.text()).toContain('<form method="post"');
    const stillOn = (await call(ctx, "GET", "/me", { token })).body as MeResponse;
    expect(stillOn.profile?.digestFrequency).toBe("weekly");
    // The confirm button's POST answers a page; the mail client's one-click POST answers JSON.
    const done = await handleApi(
      new Request(link, { method: "POST", headers: { accept: "text/html" } }),
      ctx,
    );
    expect(await done.text()).toContain("You're unsubscribed");
    const me = (await call(ctx, "GET", "/me", { token })).body as MeResponse;
    expect(me.profile?.digestFrequency).toBe("off");
    const post = await handleApi(new Request(link, { method: "POST" }), ctx);
    expect(await post.json()).toEqual({ ok: true });
  });

  it("limits Send now to 3 an hour", async () => {
    const ctx = replayContext();
    const token = await onboarded(ctx, "sam@example.test");
    const services = await ctx.services();
    const userId = ((await call(ctx, "GET", "/me", { token })).body as MeResponse).user.id;
    for (let index = 0; index < 3; index++)
      await services.store.recordDigest(
        userId,
        { kind: "manual", eventIds: [], resendId: null, status: "sent" },
        services.now(),
      );
    expect((await call(ctx, "POST", "/digest/send-now", { token })).body).toEqual({
      error: "rate_limited",
    });
  });

  it("mails a burst of parallel presses once", async () => {
    const ctx = replayContext();
    const token = await onboarded(ctx, "kim@example.test");
    const results = await Promise.all(
      Array.from({ length: 5 }, () => call(ctx, "POST", "/digest/send-now", { token })),
    );
    expect(results.filter((result) => result.status === 200)).toHaveLength(1);
    expect(results.filter((result) => result.status === 429)).toHaveLength(4);
    expect((await outbox(ctx)).filter((message) => message.to === "kim@example.test")).toHaveLength(
      1,
    );
  });
});
