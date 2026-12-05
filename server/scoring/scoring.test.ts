import { describe, expect, it } from "vitest";
import type { Profile } from "../../src/shared/profile.js";
import { LlmError, type LlmClient, type LlmRequest, type LlmResponse } from "../pipeline/llm.js";
import { NO_DETAILS } from "../pipeline/types.js";
import { MemoryStore } from "../store/memory.js";
import type { PublicEvent } from "../store/store.js";
import { buildFeed, type FeedQuery } from "./feed.js";
import {
  heuristicScore,
  inWindow,
  interestMatches,
  isCandidate,
  profileHash,
  tierFor,
} from "./match.js";
import { scoringUrl, validateScores } from "./prompt.js";
import { DAILY_SCORE_CALLS, scoreAllUsers, scoreUser } from "./score-user.js";

const now = new Date("2026-12-05T10:00:00.000Z");

function event(overrides: Partial<PublicEvent> = {}): PublicEvent {
  return {
    ...NO_DETAILS,
    id: 1,
    status: "ready",
    origin: "scout",
    source: "test",
    sourceId: "1",
    canonicalUrl: "https://example.test/1",
    title: "Robotics Hack",
    organiser: null,
    type: "hackathon",
    startsAt: "2027-01-10T08:00:00.000Z",
    endsAt: "2027-01-11T18:00:00.000Z",
    timezone: "Europe/Athens",
    locationText: "Technopolis, Athens, Greece",
    isOnline: false,
    scoutedCityId: null,
    accessType: "open",
    registerUrl: null,
    prizes: null,
    tags: ["robotics"],
    unverifiedFields: [],
    ...overrides,
  };
}

const input = {
  displayName: "Alex",
  cityId: "athens",
  formats: ["local", "online"] as Profile["formats"],
  interests: ["ai", "robotics"],
  goals: "Win a robotics competition",
  socialUrl: null,
  showGoing: false,
  digestFrequency: "weekly" as const,
};
const profile: Profile = {
  ...input,
  id: "u1",
  profileHash: profileHash(input),
  onboardedAt: now.toISOString(),
};

describe("profileHash", () => {
  it("ignores order and fields scoring doesn't read", () => {
    const hash = profileHash(input);
    expect(
      profileHash({ ...input, interests: ["robotics", "ai"], formats: ["online", "local"] }),
    ).toBe(hash);
    expect(profileHash({ ...input, goals: "Ship a startup" })).not.toBe(hash);
    expect(profileHash({ ...input, cityId: "berlin" })).not.toBe(hash);
  });
});

describe("tierFor", () => {
  it("places events relative to the user's city", () => {
    expect(tierFor(event({ isOnline: true }), "athens")).toBe("online");
    expect(tierFor(event(), "athens")).toBe("local");
    expect(tierFor(event({ locationText: "Thessaloniki, Greece" }), "athens")).toBe("country");
    expect(tierFor(event({ locationText: "Berlin, Germany" }), "athens")).toBe("abroad");
    expect(tierFor(event({ locationText: "Venue", scoutedCityId: "athens" }), "athens")).toBe(
      "local",
    );
    expect(
      tierFor(event({ locationText: "Venue", city: "Athens", country: "Greece" }), "athens"),
    ).toBe("local");
    expect(tierFor(event(), null)).toBe("abroad");
  });
});

describe("isCandidate", () => {
  it("applies the hard pre-filters", () => {
    const ok = (e: PublicEvent, p = profile, status?: "dismissed") =>
      isCandidate(e, p, tierFor(e, p.cityId), status, now);
    expect(ok(event())).toBe(true);
    expect(ok(event(), profile, "dismissed")).toBe(false);
    expect(
      ok(event({ endsAt: "2026-12-01T00:00:00.000Z", startsAt: "2026-11-30T00:00:00.000Z" })),
    ).toBe(false);
    expect(ok(event({ status: "closed" }))).toBe(false);
    // Abroad needs "willing to travel"; online needs "online".
    expect(ok(event({ locationText: "Berlin, Germany" }))).toBe(false);
    expect(
      ok(event({ locationText: "Berlin, Germany" }), { ...profile, formats: ["travel"] }),
    ).toBe(true);
    expect(ok(event({ isOnline: true }), { ...profile, formats: ["local"] })).toBe(false);
    // "Anywhere" users have no home to be far from.
    expect(ok(event({ locationText: "Berlin, Germany" }), { ...profile, cityId: null })).toBe(true);
  });

  it("keeps the 180-day window and undated events", () => {
    expect(inWindow(event({ startsAt: "2027-07-01T00:00:00.000Z", endsAt: null }), now)).toBe(
      false,
    );
    expect(inWindow(event({ startsAt: null, endsAt: null }), now)).toBe(true);
    expect(inWindow(event({ startsAt: "2026-12-04T00:00:00.000Z", endsAt: null }), now)).toBe(
      false,
    );
  });
});

describe("heuristicScore", () => {
  it("matches whole words and stays under 8", () => {
    expect(interestMatches(event({ title: "Maintainers meetup", tags: [] }), ["ai"])).toBe(0);
    expect(interestMatches(event({ title: "AI night", tags: [] }), ["ai"])).toBe(1);
    const best = heuristicScore(
      event({ tags: ["ai", "robotics"], startsAt: "2026-12-10T08:00:00.000Z", endsAt: null }),
      profile,
      "local",
      now,
    );
    expect(best).toBe(7);
    expect(heuristicScore(event({ tags: [], title: "Mixer" }), profile, "abroad", now)).toBe(1);
  });
});

describe("validateScores", () => {
  it("drops unknown ids, bad scores and empty reasons, and cuts long reasons", () => {
    const text = JSON.stringify({
      scores: [
        { event_id: 1, score: 9, reason: " Great fit " },
        { event_id: 2, score: 7.5, reason: "fractional" },
        { event_id: 3, score: 11, reason: "too high" },
        { event_id: 4, score: 5, reason: "  " },
        { event_id: 99, score: 5, reason: "not asked" },
        { event_id: 1, score: 2, reason: "duplicate" },
        { event_id: 5, score: 4, reason: "x".repeat(200) },
      ],
    });
    const valid = validateScores(text, new Set([1, 2, 3, 4, 5]));
    expect([...valid.keys()]).toEqual([1, 5]);
    expect(valid.get(1)).toEqual({ score: 9, reason: "Great fit" });
    expect(valid.get(5)?.reason).toHaveLength(140);
    expect(validateScores("not json", new Set([1])).size).toBe(0);
    expect(validateScores(null, new Set([1])).size).toBe(0);
  });
});

/** Answers each call with `respond(asked ids, call number)`; an Error rejects the call. */
class FakeLlm implements LlmClient {
  readonly requests: LlmRequest[] = [];
  private readonly respond: (ids: number[], call: number) => LlmResponse | Error;

  constructor(respond: (ids: number[], call: number) => LlmResponse | Error) {
    this.respond = respond;
  }

  complete(request: LlmRequest): Promise<LlmResponse> {
    this.requests.push(request);
    const ids = (request.url.split("/").pop() ?? "").split("-").map(Number);
    const result = this.respond(ids, this.requests.length);
    return result instanceof Error ? Promise.reject(result) : Promise.resolve(result);
  }
}

function answer(entries: { event_id: number; score: number; reason: string }[]): LlmResponse {
  return {
    text: JSON.stringify({ scores: entries }),
    stopReason: "end_turn",
    usage: { inputTokens: 1000, outputTokens: 100 },
  };
}

async function storeWith(count: number): Promise<MemoryStore> {
  const store = new MemoryStore();
  for (let index = 1; index <= count; index++) {
    const id = await store.insertIfNew(
      {
        source: "t",
        sourceId: String(index),
        canonicalUrl: `https://example.test/${String(index)}`,
        dedupeHash: null,
        title: `AI Hack ${String(index)}`,
        organiser: null,
        type: "hackathon",
        startsAt: "2027-01-10T08:00:00.000Z",
        endsAt: null,
        timezone: "Europe/Athens",
        locationText: "Athens, Greece",
        isOnline: false,
        scoutedCityId: null,
        accessType: "open",
        registerUrl: null,
        prizes: null,
        tags: ["ai"],
        unverifiedFields: [],
      },
      now,
    );
    if (id === null) throw new Error("dup");
    const stored = await store.getEvent(id);
    if (stored === null) throw new Error("missing");
    await store.applyExtraction(id, { ...stored, ...NO_DETAILS }, "ready", now);
  }
  await store.forUser("u1").saveProfile(input, profile.profileHash, now);
  return store;
}

function deps(store: MemoryStore, llm: LlmClient, monthlyBudgetUsd = 10) {
  return { store, llm, now: () => now, monthlyBudgetUsd };
}

describe("scoreUser", () => {
  it("scores the top 50 in 2 batches of 25 and is a no-op once fresh", async () => {
    const store = await storeWith(60);
    const llm = new FakeLlm((ids) =>
      answer(ids.map((id) => ({ event_id: id, score: id % 11, reason: `reason ${String(id)}` }))),
    );
    const result = await scoreUser(deps(store, llm), "u1");
    expect(result).toMatchObject({ status: "scored", llmScored: 50, heuristic: 0 });
    expect(llm.requests).toHaveLength(2);
    expect(llm.requests.every((request) => request.prompt.split("\n").length === 4 + 25)).toBe(
      true,
    );
    expect(store.llmCalls.filter((call) => call.purpose === "score")).toHaveLength(2);
    // Idempotent per (user, profile hash): the top 50 are fresh, so a repeat call is a no-op.
    expect((await scoreUser(deps(store, llm), "u1")).status).toBe("fresh");
    expect(llm.requests).toHaveLength(2);
    // The cron looks deeper and scores the remaining 10.
    expect(await scoreUser(deps(store, llm), "u1", 100)).toMatchObject({ llmScored: 10 });
    expect(llm.requests).toHaveLength(3);
  });

  it("shares one run between parallel calls for the same user", async () => {
    const store = await storeWith(3);
    const llm = new FakeLlm((ids) =>
      answer(ids.map((id) => ({ event_id: id, score: 7, reason: "fits" }))),
    );
    const [first, second] = await Promise.all([
      scoreUser(deps(store, llm), "u1"),
      scoreUser(deps(store, llm), "u1"),
    ]);
    expect(first).toBe(second);
    expect(llm.requests).toHaveLength(1);
  });

  it("never downgrades an LLM score another run saved meanwhile", async () => {
    const store = await storeWith(1);
    const failing = new FakeLlm(() => new LlmError("down", "systemic"));
    const llmScore = {
      eventId: 1,
      score: 9,
      reason: "fits",
      model: "haiku" as const,
      profileHash: profile.profileHash,
      scoredAt: now.toISOString(),
    };
    // The other run's write lands while this run's LLM call is failing.
    const racing = {
      ...deps(store, failing),
      llm: {
        complete: async (request: LlmRequest) => {
          await store.saveScores("u1", [llmScore]);
          return failing.complete(request);
        },
      },
    };
    await scoreUser(racing, "u1");
    expect(await store.scoresFor("u1")).toEqual([llmScore]);
  });

  it("retries dropped ids once, then stores the heuristic for the rest", async () => {
    const store = await storeWith(4);
    const llm = new FakeLlm((ids, call) =>
      answer(
        ids
          .filter((id) => call > 1 || id <= 2)
          .filter((id) => id !== 4)
          .map((id) => ({ event_id: id, score: 8, reason: "fits" })),
      ),
    );
    const result = await scoreUser(deps(store, llm), "u1");
    expect(result).toMatchObject({ llmScored: 3, heuristic: 1 });
    expect(llm.requests).toHaveLength(2);
    expect(llm.requests[1]?.url).toBe(scoringUrl(profile.profileHash, [3, 4]));
    const scores = await store.scoresFor("u1");
    expect(scores.find((score) => score.eventId === 4)).toMatchObject({
      model: "heuristic",
      reason: null,
    });
  });

  it("falls back to the heuristic when the LLM is down or over budget", async () => {
    const down = await storeWith(3);
    const failing = new FakeLlm(() => new LlmError("anthropic: overloaded", "systemic"));
    const result = await scoreUser(deps(down, failing), "u1");
    expect(result).toMatchObject({ llmScored: 0, heuristic: 3 });
    expect(result.notes).toEqual(["LLM unavailable (systemic)"]);
    expect((await down.scoresFor("u1")).every((score) => score.model === "heuristic")).toBe(true);

    const broke = await storeWith(3);
    const unused = new FakeLlm(() => answer([]));
    const capped = await scoreUser(deps(broke, unused, 0), "u1");
    expect(capped.notes).toEqual(["LLM monthly budget reached"]);
    expect(unused.requests).toHaveLength(0);
  });

  it("stops at the daily call cap", async () => {
    const store = await storeWith(3);
    for (let index = 0; index < DAILY_SCORE_CALLS; index++) {
      await store.recordLlmCall({
        runId: null,
        userId: "u1",
        purpose: "score",
        url: "x",
        model: "claude-haiku-5-5",
        outcome: "ok",
        inputTokens: 0,
        outputTokens: 0,
        costUsd: 0,
        at: now,
      });
    }
    const llm = new FakeLlm(() => answer([]));
    const result = await scoreUser(deps(store, llm), "u1");
    expect(result.notes).toEqual(["daily scoring cap reached"]);
    expect(llm.requests).toHaveLength(0);
  });

  it("scores every onboarded user in the cron step", async () => {
    const store = await storeWith(3);
    await store.forUser("u2").saveProfile({ ...input, interests: ["web"] }, "h2", now);
    const llm = new FakeLlm((ids) =>
      answer(ids.map((id) => ({ event_id: id, score: 7, reason: "fits" }))),
    );
    expect(await scoreAllUsers(deps(store, llm))).toEqual({
      users: 2,
      failed: 0,
      llmScored: 6,
      heuristic: 0,
      notes: [],
    });
    expect((await store.scoresFor("u2")).map((score) => score.profileHash)).toEqual([
      "h2",
      "h2",
      "h2",
    ]);
  });

  it("keeps scoring other users when one fails", async () => {
    const store = await storeWith(2);
    await store.forUser("u2").saveProfile(input, "h2", now);
    const original = store.saveScores.bind(store);
    store.saveScores = (userId, scores) =>
      userId === "u1" ? Promise.reject(new Error("503")) : original(userId, scores);
    const llm = new FakeLlm((ids) =>
      answer(ids.map((id) => ({ event_id: id, score: 7, reason: "fits" }))),
    );
    expect(await scoreAllUsers(deps(store, llm))).toMatchObject({ users: 1, failed: 1 });
    expect(await store.scoresFor("u2")).toHaveLength(2);
  });

  it("does nothing before onboarding", async () => {
    const llm = new FakeLlm(() => answer([]));
    expect((await scoreUser(deps(new MemoryStore(), llm), "nobody")).status).toBe("not_onboarded");
  });
});

describe("buildFeed", () => {
  const events = [
    event({ id: 1, title: "AI night", tags: ["ai"] }),
    event({ id: 2, tags: ["robotics", "ai"] }),
    event({ id: 3, tags: [], title: "Design night" }),
  ];
  const query: FeedQuery = { view: "all", min: 0, type: null, format: null };

  it("orders by fresh LLM score, else heuristic, and reports pending scoring", () => {
    const quick = buildFeed(profile, events, new Map(), [], now, query);
    expect(quick.items.map((item) => item.event.id)).toEqual([2, 1, 3]);
    expect(quick.items.every((item) => item.source === "quick" && item.reason === null)).toBe(true);
    expect(quick.scoringPending).toBe(true);

    const scored = [1, 2, 3].map((eventId) => ({
      eventId,
      score: eventId === 3 ? 9 : 4,
      reason: "r",
      model: "haiku" as const,
      profileHash: profile.profileHash,
      scoredAt: now.toISOString(),
    }));
    const feed = buildFeed(profile, events, new Map(), scored, now, query);
    expect(feed.items.map((item) => item.event.id)).toEqual([3, 2, 1]);
    expect(feed.scoringPending).toBe(false);
    // A recent Quick match waits; an old one is retried quietly.
    const quickRow = (scoredAt: string) =>
      [1, 2, 3].map((eventId) => ({
        eventId,
        score: 3,
        reason: null,
        model: "heuristic" as const,
        profileHash: profile.profileHash,
        scoredAt,
      }));
    expect(
      buildFeed(profile, events, new Map(), quickRow(now.toISOString()), now, query).scoringPending,
    ).toBe(false);
    expect(
      buildFeed(profile, events, new Map(), quickRow("2026-12-05T09:00:00.000Z"), now, query)
        .scoringPending,
    ).toBe(true);
    // Stale scores (another profile hash) don't count.
    const stale = scored.map((score) => ({ ...score, profileHash: "old" }));
    expect(buildFeed(profile, events, new Map(), stale, now, query).scoringPending).toBe(true);
  });

  it("filters by view, min score, type and format", () => {
    const statuses = new Map([
      [1, "saved" as const],
      [3, "dismissed" as const],
    ]);
    const ids = (q: Partial<FeedQuery>) =>
      buildFeed(profile, events, statuses, [], now, { ...query, ...q }).items.map(
        (item) => item.event.id,
      );
    expect(ids({})).toEqual([2, 1]);
    expect(ids({ view: "saved" })).toEqual([1]);
    expect(ids({ view: "dismissed" })).toEqual([3]);
    expect(ids({ min: 6 })).toEqual([2]);
    expect(ids({ type: "meetup" })).toEqual([]);
    expect(ids({ format: "online" })).toEqual([]);
    expect(ids({ format: "local" })).toEqual([2, 1]);
  });
});
