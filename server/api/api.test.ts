import { describe, expect, it, vi } from "vitest";
import type { DigestResponse, FeedResponse, MeResponse } from "../../src/shared/api.js";
import type { MailMessage } from "../digest/mailer.js";
import { handleApi, type ApiContext } from "./router.js";
import { createReplayServices, lazyServices } from "./services.js";
import { latestAuthMail, linkToken, replayAuthCall, signUpConfirmed } from "./test-auth.js";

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

function signUp(ctx: ApiContext, email: string): Promise<string> {
  return signUpConfirmed(ctx, email);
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

  it("measures unique scored impressions and opens, preserves plans when registration changes", async () => {
    const ctx = replayContext();
    const token = await signUp(ctx, "views@example.test");
    await call(ctx, "PUT", "/me", { token, body: alex });
    await call(ctx, "POST", "/score", { token });
    const feed = async (view = "all") =>
      (await call(ctx, "GET", "/feed?view=" + view, { token })).body as FeedResponse;
    const event = (await feed()).events[0];
    if (!event) throw new Error("missing recommendation");
    const id = event.id;
    const store = (await ctx.services()).store;
    const row = await store.getEvent(id);
    if (!row) throw new Error("missing event");
    expect((await call(ctx, "POST", "/recommendations")).status).toBe(401);
    expect(
      (await call(ctx, "POST", "/recommendations", { token, body: { seen: [-1], opened: [] } }))
        .status,
    ).toBe(400);
    await call(ctx, "POST", "/recommendations", {
      token,
      body: { seen: [id, id, 99999], opened: [id] },
    });
    await call(ctx, "POST", "/events/" + String(id) + "/status", {
      token,
      body: { status: "saved" },
    });
    expect(await store.recommendationStats(new Date(0))).toEqual({
      seen: 1,
      opened: 1,
      saved: 1,
      going: 0,
    });
    const { source, sourceId } = row;
    for (const registration of ["sold-out", "cancelled", "waitlist", "open"] as const) {
      await store.refreshRegistrations([{ source, sourceId, registration }]);
      expect((await feed()).events.some((e) => e.id === id)).toBe(
        ["waitlist", "open"].includes(registration),
      );
      const saved = (await feed("saved")).events.find((e) => e.id === id);
      expect(saved).toBeDefined();
      expect(saved?.registration).toBe(registration === "open" ? undefined : registration);
    }
  });

  it("rejects oversized JSON bodies", async () => {
    const ctx = replayContext();
    const token = await signUp(ctx, "large@example.test");
    const response = await call(ctx, "PUT", "/me", {
      token,
      body: { ...alex, goals: "x".repeat(20_000) },
    });
    expect(response.status).toBe(413);
    expect(response.body).toEqual({ error: "too_large" });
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
      ["Athens Autonomous Robotics Competition", 9],
      ["Global Online AI Hackathon", 9],
      ["Athens AI Meetup: Agents in Production", 6],
      ["Product Design Systems Meetup (Online)", 2],
    ]);
    const globalHackathon = feed.events.find(
      (event) => event.title === "Global Online AI Hackathon",
    );
    expect(globalHackathon?.scoreParts).toEqual({
      fit: 3,
      payoff: 2,
      handsOn: 2,
      logistics: 2,
      eligible: true,
    });
    expect(globalHackathon?.reason).toContain("48-hour");
    const robotics = feed.events.find(
      (event) => event.title === "Athens Autonomous Robotics Competition",
    );
    expect(robotics?.accessType).toBe("application");
    expect(robotics?.applyDeadline).toMatch(/^2027-/);
    expect(robotics?.resultsDate).toMatch(/^2027-/);

    // Idempotent: a repeat call while scores are fresh makes no LLM call.
    expect((await call(ctx, "POST", "/score", { token })).body).toMatchObject({ status: "fresh" });
    const calls = await call(ctx, "GET", "/__test/llm-calls");
    expect((calls.body as { calls: unknown[] }).calls).toHaveLength(1);

    const top = await call(ctx, "GET", "/feed?min=8", { token });
    expect(titles(top.body)).toEqual([
      "Athens Autonomous Robotics Competition",
      "Global Online AI Hackathon",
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

  it("needs the emailed link before the first sign-in", async () => {
    const ctx = replayContext();
    const redirectTo = "http://localhost:5173/signin";
    const signup = await replayAuthCall(ctx, "signup", {
      email: "Alex@example.test",
      password: "correct-horse",
      redirectTo,
    });
    expect(signup.body).toEqual({ status: "check-email" });
    const early = await replayAuthCall(ctx, "signin", {
      email: "alex@example.test",
      password: "correct-horse",
    });
    expect(early.body).toEqual({ error: "email_not_confirmed" });

    // Resend issues a fresh link; either one confirms, and each works once.
    await replayAuthCall(ctx, "resend", { email: "alex@example.test", redirectTo });
    const mail = await latestAuthMail(ctx, "alex@example.test");
    expect(mail.kind).toBe("signup");
    expect(mail.link.startsWith(`${redirectTo}#`)).toBe(true);
    const verified = await replayAuthCall(ctx, "verify", { token: linkToken(mail) });
    expect(verified.body).toMatchObject({ type: "signup", user: { email: "alex@example.test" } });
    const reused = await replayAuthCall(ctx, "verify", { token: linkToken(mail) });
    expect(reused.body).toEqual({ error: "invalid_link" });

    const signin = await replayAuthCall(ctx, "signin", {
      email: "alex@example.test",
      password: "correct-horse",
    });
    expect(typeof signin.body.accessToken).toBe("string");
  });

  it("answers sign-up and reset alike whether or not the email has an account", async () => {
    const ctx = replayContext();
    await signUp(ctx, "alex@example.test");
    const redirectTo = "http://localhost:5173/reset-password";
    const before = ((await replayAuthCall(ctx, "mail")).body.messages as unknown[]).length;
    const again = await replayAuthCall(ctx, "signup", {
      email: "alex@example.test",
      password: "another-pass",
      redirectTo,
    });
    expect(again.body).toEqual({ status: "check-email" });
    const unknown = await replayAuthCall(ctx, "recover", {
      email: "nobody@example.test",
      redirectTo,
    });
    expect(unknown.body).toEqual({ ok: true });
    // A confirmed account gets no second confirmation, and no one gets a reset they can't use.
    expect(((await replayAuthCall(ctx, "mail")).body.messages as unknown[]).length).toBe(before);
    // The original password still works: a repeat sign-up never changes it.
    const signin = await replayAuthCall(ctx, "signin", {
      email: "alex@example.test",
      password: "correct-horse",
    });
    expect(typeof signin.body.accessToken).toBe("string");
  });

  it("resets a password through the emailed link", async () => {
    const ctx = replayContext();
    await signUp(ctx, "alex@example.test");
    await replayAuthCall(ctx, "recover", {
      email: "alex@example.test",
      redirectTo: "http://localhost:5173/reset-password",
    });
    const mail = await latestAuthMail(ctx, "alex@example.test");
    expect(mail.kind).toBe("recovery");
    const { body } = await replayAuthCall(ctx, "verify", { token: linkToken(mail) });
    const token = body.accessToken as string;
    const weak = await replayAuthCall(ctx, "password", { password: "short" }, token);
    expect(weak.body).toEqual({ error: "weak_password" });
    expect((await replayAuthCall(ctx, "password", { password: "new-horse-staple" })).status).toBe(
      401,
    );
    const stale = await replayAuthCall(
      ctx,
      "password",
      { password: "new-horse-staple" },
      "replay.x",
    );
    expect(stale.body).toEqual({ error: "invalid_link" });
    expect(
      (await replayAuthCall(ctx, "password", { password: "new-horse-staple" }, token)).body,
    ).toEqual({ ok: true });

    const old = await replayAuthCall(ctx, "signin", {
      email: "alex@example.test",
      password: "correct-horse",
    });
    expect(old.body).toEqual({ error: "invalid_credentials" });
    const fresh = await replayAuthCall(ctx, "signin", {
      email: "alex@example.test",
      password: "new-horse-staple",
    });
    expect(typeof fresh.body.accessToken).toBe("string");
  });

  it("refuses short passwords, bad emails and odd redirects", async () => {
    const ctx = replayContext();
    const redirectTo = "http://localhost:5173/signin";
    const short = await replayAuthCall(ctx, "signup", {
      email: "alex@example.test",
      password: "seven77",
      redirectTo,
    });
    expect(short.body).toEqual({ error: "weak_password" });
    const email = await replayAuthCall(ctx, "signup", {
      email: "not-an-email",
      password: "correct-horse",
      redirectTo,
    });
    expect(email.body).toEqual({ error: "invalid_email" });
    const redirect = await replayAuthCall(ctx, "signup", {
      email: "alex@example.test",
      password: "correct-horse",
      redirectTo: "javascript:alert(1)",
    });
    expect(redirect.body).toEqual({ error: "invalid_redirect" });
    const wrong = await replayAuthCall(ctx, "signin", {
      email: "alex@example.test",
      password: "nope-nope",
    });
    expect(wrong.body).toEqual({ error: "invalid_credentials" });
  });
});

describe("active users", () => {
  it("records one activity row per signed-in user per UTC day", async () => {
    let clock = new Date("2026-12-05T10:00:00.000Z");
    const services = createReplayServices().then((base) => ({ ...base, now: () => clock }));
    const ctx: ApiContext = { mode: "replay", services: () => services };
    const activity = async () =>
      ((await call(ctx, "GET", "/__test/activity")).body as { activity: unknown[] }).activity;

    expect((await call(ctx, "GET", "/me", { token: "forged" })).status).toBe(401);
    expect(await activity()).toEqual([]);

    const token = await signUp(ctx, "active@example.test");
    const me = (await call(ctx, "GET", "/me", { token })).body as MeResponse;
    await call(ctx, "PUT", "/me", { token, body: alex });
    await call(ctx, "GET", "/feed", { token });
    expect(await activity()).toEqual([{ userId: me.user.id, day: "2026-12-05" }]);

    clock = new Date("2026-12-06T00:00:01.000Z");
    await call(ctx, "GET", "/me", { token });
    expect(await activity()).toEqual([
      { userId: me.user.id, day: "2026-12-05" },
      { userId: me.user.id, day: "2026-12-06" },
    ]);
  });

  it("never fails a request when recording activity fails, and retries on the next one", async () => {
    const services = createReplayServices();
    const ctx: ApiContext = { mode: "replay", services: () => services };
    const token = await signUp(ctx, "flaky@example.test");
    const { store } = await services;
    const write = vi.spyOn(store, "recordActivity").mockRejectedValueOnce(new Error("db down"));
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      expect((await call(ctx, "GET", "/me", { token })).status).toBe(200);
      expect(errors).toHaveBeenCalledWith("record activity:", expect.any(Error));
      expect(await store.activitySince("0000-01-01")).toEqual([]);
      expect((await call(ctx, "GET", "/me", { token })).status).toBe(200);
      expect(await store.activitySince("0000-01-01")).toHaveLength(1);
      expect(write).toHaveBeenCalledTimes(2);
    } finally {
      write.mockRestore();
      errors.mockRestore();
    }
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
    expect((await call(ctx, "GET", "/__test/activity")).status).toBe(404);
    for (const action of ["signin", "resend", "recover", "verify", "password"])
      expect((await call(ctx, "POST", `/__test/auth/${action}`, { body: {} })).status).toBe(404);
    expect((await call(ctx, "GET", "/__test/auth/mail")).status).toBe(404);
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
