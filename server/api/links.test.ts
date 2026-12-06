import { describe, expect, it } from "vitest";
import type { AddLinkLine, FeedResponse, GoersResponse } from "../../src/shared/api.js";
import { handleApi, type ApiContext } from "./router.js";
import { createReplayServices, lazyServices } from "./services.js";

const SUMMIT = "https://example.test/events/robotics-summit";

function replayContext(): ApiContext {
  return { mode: "replay", services: lazyServices(() => createReplayServices()) };
}

async function send(
  ctx: ApiContext,
  method: string,
  path: string,
  options: { token?: string; body?: unknown } = {},
): Promise<Response> {
  const headers = new Headers({ "content-type": "application/json" });
  if (options.token !== undefined) headers.set("authorization", `Bearer ${options.token}`);
  return handleApi(
    new Request(`http://x/api${path}`, {
      method,
      headers,
      ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
    }),
    ctx,
  );
}

async function call<T>(
  ctx: ApiContext,
  method: string,
  path: string,
  options: { token?: string; body?: unknown } = {},
): Promise<T> {
  const response = await send(ctx, method, path, options);
  expect(response.status).toBe(200);
  return (await response.json()) as T;
}

const profile: Record<string, unknown> = {
  displayName: "Alex",
  cityId: "athens",
  formats: ["local", "online"],
  interests: ["AI", "robotics"],
  goals: "Win a robotics competition this year",
  socialUrl: "https://github.com/alex",
  showGoing: true,
  digestFrequency: "weekly",
};

async function onboard(
  ctx: ApiContext,
  email: string,
  overrides: Record<string, unknown> = {},
): Promise<string> {
  const { accessToken } = await call<{ accessToken: string }>(ctx, "POST", "/__test/auth/signup", {
    body: { email, password: "correct-horse" },
  });
  await call(ctx, "PUT", "/me", { token: accessToken, body: { ...profile, ...overrides } });
  return accessToken;
}

async function addLink(ctx: ApiContext, token: string, url: string): Promise<AddLinkLine[]> {
  const response = await send(ctx, "POST", "/events/from-url", { token, body: { url } });
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toContain("application/x-ndjson");
  return (await response.text())
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => JSON.parse(line) as AddLinkLine);
}

async function extractCalls(ctx: ApiContext, url: string): Promise<number> {
  const { calls } = await call<{ calls: { purpose: string; url: string }[] }>(
    ctx,
    "GET",
    "/__test/llm-calls",
  );
  return calls.filter((entry) => entry.purpose === "extract" && entry.url === url).length;
}

describe("add-by-link (SPEC E2E step 6)", () => {
  it("adds, scores and marks the event, then serves the cache on a repeat", async () => {
    const ctx = replayContext();
    const token = await onboard(ctx, "alex@example.test");
    await call(ctx, "POST", "/score", { token });

    const lines = await addLink(ctx, token, SUMMIT);
    expect(lines).toEqual([
      { type: "stage", stage: "fetching" },
      { type: "stage", stage: "reading" },
      { type: "stage", stage: "scoring" },
      { type: "result", ok: true, eventId: 7, already: false },
    ]);

    const feed = await call<FeedResponse>(ctx, "GET", "/feed", { token });
    const added = feed.events.find((event) => event.id === 7);
    expect(added).toMatchObject({
      title: "Robotics Summit Athens 2027",
      addedByMe: true,
      score: 7,
      scoreSource: "llm",
      organiser: "Hellenic Robotics Society",
      tier: "local",
      accessType: "open",
      startsAt: "2027-03-13T08:00:00.000Z",
      timezone: "Europe/Athens",
    });
    expect(added?.reason).toContain("Robotics research");
    expect(feed.events.filter((event) => event.addedByMe).map((event) => event.id)).toEqual([7]);

    // Same URL, with tracking params and a trailing slash: the cache, no new LLM call.
    const again = await addLink(ctx, token, `${SUMMIT}/?utm_source=x`);
    expect(again.at(-1)).toEqual({ type: "result", ok: true, eventId: 7, already: true });
    expect(await extractCalls(ctx, SUMMIT)).toBe(1);
  });

  it("refuses bad and private links before fetching anything", async () => {
    const ctx = replayContext();
    const token = await onboard(ctx, "alex@example.test");
    for (const [url, error] of [
      ["not a url", "bad_url"],
      ["ftp://example.test/x", "bad_url"],
      ["http://127.0.0.1/admin", "blocked_address"],
      ["http://[::1]/", "blocked_address"],
      ["http://169.254.169.254/latest", "blocked_address"],
      ["https://example.test:8443/x", "bad_url"],
    ] as const) {
      const lines = await addLink(ctx, token, url);
      expect(lines).toHaveLength(1);
      expect(lines[0]).toMatchObject({ type: "result", ok: false, error });
    }
    const { calls } = await call<{ calls: unknown[] }>(ctx, "GET", "/__test/llm-calls");
    expect(calls).toEqual([]);
  });

  it("needs a session", async () => {
    const ctx = replayContext();
    const response = await send(ctx, "POST", "/events/from-url", { body: { url: SUMMIT } });
    expect(response.status).toBe(401);
  });
});

describe("Who's Going (SPEC E2E step 7)", () => {
  it("counts and lists opted-in goers only", async () => {
    const ctx = replayContext();
    const alex = await onboard(ctx, "alex@example.test");
    const quiet = await onboard(ctx, "quiet@example.test", {
      displayName: "Quiet",
      showGoing: false,
    });
    const sam = await onboard(ctx, "sam@example.test", { displayName: "Sam", socialUrl: null });

    await call(ctx, "POST", "/events/2/status", { token: alex, body: { status: "going" } });
    await call(ctx, "POST", "/events/2/status", { token: quiet, body: { status: "going" } });
    await call(ctx, "POST", "/score", { token: sam });

    const feed = await call<FeedResponse>(ctx, "GET", "/feed", { token: sam });
    expect(feed.events.find((event) => event.id === 2)?.goingCount).toBe(1);
    expect(feed.events.find((event) => event.id === 1)?.goingCount).toBe(0);
    const { goers } = await call<GoersResponse>(ctx, "GET", "/events/2/goers", { token: sam });
    expect(goers).toEqual([{ displayName: "Alex", socialUrl: "https://github.com/alex" }]);

    expect((await send(ctx, "GET", "/events/2/goers")).status).toBe(401);
    expect((await send(ctx, "GET", "/events/x/goers", { token: sam })).status).toBe(404);
  });
});

describe("link events stay private to the users who added them", () => {
  it("never shows (or scores) one user's pasted page for another", async () => {
    const ctx = replayContext();
    const alex = await onboard(ctx, "alex@example.test");
    const sam = await onboard(ctx, "sam@example.test", { displayName: "Sam" });
    await call(ctx, "POST", "/score", { token: alex });
    expect((await addLink(ctx, alex, SUMMIT)).at(-1)).toMatchObject({ ok: true, eventId: 7 });

    // Sam's top candidates are unchanged, so the recorded batch (1-2-3-5) still applies.
    expect(await call(ctx, "POST", "/score", { token: sam })).toMatchObject({ llmScored: 4 });
    const samFeed = await call<FeedResponse>(ctx, "GET", "/feed", { token: sam });
    expect(samFeed.events.map((event) => event.id)).not.toContain(7);

    // Alex's link is invisible to Sam everywhere, not just in the feed.
    await call(ctx, "POST", "/events/7/status", { token: alex, body: { status: "going" } });
    const goers = await call<GoersResponse>(ctx, "GET", "/events/7/goers", { token: sam });
    expect(goers.goers).toEqual([]);
    const denied = await send(ctx, "POST", "/events/7/status", {
      token: sam,
      body: { status: "going" },
    });
    expect(denied.status).toBe(404);

    // Sam pasting the same link: the cache (no new extraction), and now it is Sam's too. It was
    // never in Sam's lineup, so it is "added", not "already there".
    expect((await addLink(ctx, sam, SUMMIT)).at(-1)).toEqual({
      type: "result",
      ok: true,
      eventId: 7,
      already: false,
    });
    expect(await extractCalls(ctx, SUMMIT)).toBe(1);
    const after = await call<FeedResponse>(ctx, "GET", "/feed", { token: sam });
    expect(after.events.find((event) => event.id === 7)?.addedByMe).toBe(true);
  });
});
