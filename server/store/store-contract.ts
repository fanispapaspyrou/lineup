import { profileHash } from "../scoring/match.js";
import { describe, expect, it } from "vitest";
import { NO_DETAILS, type ExtractionUpdate, type ScoutedEvent } from "../pipeline/types.js";
import { OPPORTUNITY_TYPES, type ProfileInput } from "../../src/shared/profile.js";
import type { Store } from "./store.js";

/** A signed-up user the contract can act as: a real auth user and JWT on Supabase. */
export interface ContractUser {
  userId: string;
  accessToken: string;
  /** The account's email where the store can know it (Supabase auth.users); null in memory. */
  email: string | null;
}

/**
 * Behaviour every Store must share (SPEC "Risks": MemoryStore drifting from SupabaseStore).
 * Runs on MemoryStore in `npm run check` and on Supabase in `npm run smoke:live`. Every key the
 * suite writes starts with `tag`, and its clock is in 2099, so a live run never mixes with real data
 * or real spend; the live runner deletes the tagged rows afterwards.
 */
export function storeContract(
  name: string,
  open: () => Promise<Store>,
  tag: string,
  newUser: () => Promise<ContractUser>,
): void {
  const now = new Date("2099-01-10T09:00:00.000Z");
  const later = new Date("2099-01-10T10:00:00.000Z");
  let counter = 0;

  function scouted(overrides: Partial<ScoutedEvent> = {}): ScoutedEvent {
    counter++;
    return {
      source: `${tag}-src`,
      sourceId: `${tag}-${String(counter)}`,
      canonicalUrl: `https://contract.example/${tag}/${String(counter)}`,
      dedupeHash: `${tag}-hash-${String(counter)}`,
      title: "Contract Hack",
      organiser: "Org",
      type: "hackathon",
      startsAt: "2099-02-01T08:00:00.000Z",
      endsAt: "2099-02-02T18:00:00.000Z",
      timezone: "Europe/Athens",
      locationText: "Athens, Greece",
      isOnline: false,
      scoutedCityId: "athens",
      accessType: "open",
      registerUrl: null,
      prizes: "€1,000",
      tags: ["ai", "robotics"],
      unverifiedFields: ["time"],
      ...overrides,
    };
  }

  function update(overrides: Partial<ExtractionUpdate> = {}): ExtractionUpdate {
    return {
      ...NO_DETAILS,
      organiser: "Org",
      startsAt: "2099-02-01T09:00:00.000Z",
      endsAt: "2099-02-02T17:00:00.000Z",
      timezone: "Europe/Athens",
      locationText: "Technopolis, Athens, Greece",
      isOnline: false,
      accessType: "application",
      registerUrl: "https://contract.example/apply",
      prizes: "€1,000",
      tags: ["robotics"],
      unverifiedFields: [],
      city: "Athens",
      country: "Greece",
      applyDeadline: "2099-01-20T21:59:59.000Z",
      summary: "A robotics hackathon.",
      participation: "team",
      skillLevel: "intermediate",
      selectivity: "30 teams selected",
      expectedSize: 120,
      perks: "Mentoring from industry engineers",
      payoff: 2,
      handsOn: 2,
      ...overrides,
    };
  }

  describe(`Store contract: ${name}`, () => {
    it("inserts new events and refuses duplicates by URL, dedupe hash or source id", async () => {
      const store = await open();
      const first = scouted();
      const id = await store.insertIfNew(first, now);
      expect(id).toEqual(expect.any(Number));
      expect(
        await store.insertIfNew({ ...scouted(), canonicalUrl: first.canonicalUrl }, now),
      ).toBeNull();
      expect(
        await store.insertIfNew({ ...scouted(), dedupeHash: first.dedupeHash }, now),
      ).toBeNull();
      expect(await store.insertIfNew({ ...scouted(), sourceId: first.sourceId }, now)).toBeNull();
      // A null dedupe hash never collides with another null.
      expect(await store.insertIfNew(scouted({ dedupeHash: null }), now)).not.toBeNull();
      expect(await store.insertIfNew(scouted({ dedupeHash: null }), now)).not.toBeNull();
    });

    it("updates registration separately from extraction and reopens events", async () => {
      const store = await open();
      const record = scouted();
      const id = await store.insertIfNew(record, now);
      if (id === null) throw new Error("missing event");
      const { source, sourceId } = record;
      await store.refreshRegistrations([{ source, sourceId, registration: "sold-out" }]);
      expect((await store.eventsPendingExtraction(now, 100)).some((e) => e.id === id)).toBe(false);
      await store.refreshRegistrations([{ source, sourceId, registration: "confirmed" }]);
      expect((await store.getEvent(id))?.registration).toBe("sold-out");
      await store.refreshRegistrations([{ source, sourceId, registration: "waitlist" }]);
      expect((await store.getEvent(id))?.registration).toBe("waitlist");
      await store.applyExtraction(id, update(), "ready", now);
      await store.refreshRegistrations([{ source, sourceId, registration: "cancelled" }]);
      expect((await store.getEvent(id))?.registration).toBe("cancelled");
      await store.refreshRegistrations([{ source, sourceId, registration: "open" }]);
      expect(await store.getEvent(id)).toMatchObject({ status: "ready", registration: "open" });
    });

    it("round-trips every field of a stored event", async () => {
      const store = await open();
      const event = scouted({ listingText: "Listing: Contract Hack" });
      const id = await store.insertIfNew(event, now, { origin: "link" });
      if (id === null) throw new Error("not inserted");
      const stored = await store.getEvent(id);
      const { listingText, ...rest } = event;
      expect(stored).toMatchObject({
        ...rest,
        ...NO_DETAILS,
        id,
        status: "pending_extraction",
        origin: "link",
        addedBy: null,
        listingText,
      });
      expect(await store.getEvent(-1)).toBeNull();
    });

    it("applies an extraction only while the event is pending", async () => {
      const store = await open();
      const id = await store.insertIfNew(scouted(), now);
      if (id === null) throw new Error("not inserted");
      await store.applyExtraction(id, update(), "ready", later);
      expect(await store.getEvent(id)).toMatchObject({ ...update(), status: "ready" });
      await store.applyExtraction(id, update({ summary: "changed" }), "closed", later);
      expect(await store.getEvent(id)).toMatchObject({
        summary: "A robotics hackathon.",
        status: "ready",
      });
      const ready = await store.eventsByStatus("ready", 1000);
      expect(ready.map((e) => e.id)).toContain(id);
    });

    it("requeues ready scout events for re-extraction and restores the ones left pending", async () => {
      const store = await open();
      const done = await store.insertIfNew(scouted(), now);
      const left = await store.insertIfNew(scouted(), now);
      const pending = await store.insertIfNew(scouted(), now);
      const link = await store.insertIfNew(scouted(), now, { origin: "link" });
      if (done === null || left === null || pending === null || link === null)
        throw new Error("not inserted");
      for (const id of [done, left, link]) await store.applyExtraction(id, update(), "ready", now);
      // Only ready scout events move; a pending or link event is left alone.
      expect((await store.requeueForExtraction([done, left, pending, link], later)).sort()).toEqual(
        [done, left].sort(),
      );
      expect((await store.getEvent(left))?.status).toBe("pending_extraction");
      expect((await store.getEvent(link))?.status).toBe("ready");
      await store.applyExtraction(done, update({ summary: "re-extracted" }), "ready", later);
      await store.restoreReady([done, left], later);
      expect(await store.getEvent(done)).toMatchObject({
        status: "ready",
        summary: "re-extracted",
      });
      expect(await store.getEvent(left)).toMatchObject({
        status: "ready",
        summary: "A robotics hackathon.",
      });
    });

    it("lists pending events least recently tried first, without ended ones", async () => {
      const store = await open();
      const a = await store.insertIfNew(scouted(), now);
      const b = await store.insertIfNew(scouted(), now);
      const ended = await store.insertIfNew(scouted({ endsAt: "2099-01-01T00:00:00.000Z" }), now);
      if (a === null || b === null || ended === null) throw new Error("not inserted");
      await store.deferExtraction(a, later);
      const pending = (await store.eventsPendingExtraction(now, 1000)).map((e) => e.id);
      expect(pending).not.toContain(ended);
      expect(pending.indexOf(b)).toBeLessThan(pending.indexOf(a));
    });

    it("fails an extraction after the maximum number of attempts", async () => {
      const store = await open();
      const id = await store.insertIfNew(scouted(), now);
      if (id === null) throw new Error("not inserted");
      await store.failExtraction(id, 2, now);
      expect((await store.getEvent(id))?.status).toBe("pending_extraction");
      await store.failExtraction(id, 2, now);
      expect((await store.getEvent(id))?.status).toBe("extraction_failed");
    });

    it("moves a ready event when its listed dates change, keeping what its page said", async () => {
      const store = await open();
      const event = scouted({
        listingText:
          "Hackathon: X\nSubmission period: Jan 09 - 10, 2099\nParticipants registered: 1",
      });
      const id = await store.insertIfNew(event, now);
      if (id === null) throw new Error("not inserted");
      const facts = update({
        timezone: "UTC",
        eligibility: "Ages 13+",
        applyDeadline: "2099-01-20T21:59:59.000Z",
      });
      await store.applyExtraction(id, facts, "ready", now);
      const before = await store.getEvent(id);

      // More sign-ups is not a new date.
      const moreSignups = event.listingText?.replace("registered: 1", "registered: 40") ?? "";
      await store.refreshListingText({ ...event, listingText: moreSignups }, later);
      expect(await store.getEvent(id)).toEqual(before);

      const moved = {
        ...event,
        listingText: event.listingText?.replace("Jan 09 - 10", "Jan 30 - 31") ?? "",
        timezone: "UTC",
        startsAt: "2099-01-30T00:00:00.000Z",
        endsAt: "2099-01-31T23:59:59.000Z",
      };
      await store.refreshListingText(moved, later);
      const after = await store.getEvent(id);
      expect(after).toMatchObject({
        status: "ready",
        startsAt: moved.startsAt,
        endsAt: moved.endsAt,
        applyDeadline: null,
        eligibility: "Ages 13+",
        listingText: moved.listingText,
      });
      expect(after?.unverifiedFields).toEqual(expect.arrayContaining(["time", "deadline"]));
    });

    it("keeps hours read from the page on days the listing agrees with, and moves waiting events", async () => {
      const store = await open();
      const listed = (dates: string, startsAt: string, endsAt: string) =>
        scouted({ listingText: `Submission period: ${dates}`, timezone: "UTC", startsAt, endsAt });
      const event = listed("Jan 09 - 10", "2099-01-09T00:00:00.000Z", "2099-01-10T23:59:59.000Z");
      const id = await store.insertIfNew(event, now);
      if (id === null) throw new Error("not inserted");
      const longer = {
        ...event,
        listingText: "Submission period: Jan 09 - 12",
        endsAt: "2099-01-12T23:59:59.000Z",
      };
      // Still waiting for its page: the listing is all it has, so its dates follow it.
      await store.refreshListingText(longer, now);
      expect((await store.getEvent(id))?.endsAt).toBe(longer.endsAt);

      // The page was read after the listing changed: same days, better hours, a real deadline.
      const read = update({
        timezone: "UTC",
        startsAt: "2099-01-09T18:00:00.000Z",
        endsAt: "2099-01-14T12:00:00.000Z",
        applyDeadline: "2099-01-08T12:00:00.000Z",
      });
      await store.applyExtraction(id, read, "ready", now);
      const agreed = {
        ...event,
        listingText: "Submission period: Jan 09 - 14",
        endsAt: "2099-01-14T23:59:59.000Z",
      };
      await store.refreshListingText(agreed, later);
      expect(await store.getEvent(id)).toMatchObject({
        startsAt: read.startsAt,
        endsAt: read.endsAt,
        applyDeadline: read.applyDeadline,
        listingText: agreed.listingText,
      });

      // Only the end moves: the start keeps its hours.
      const extended = {
        ...event,
        listingText: "Submission period: Jan 09 - 20",
        endsAt: "2099-01-20T23:59:59.000Z",
      };
      await store.refreshListingText(extended, later);
      expect(await store.getEvent(id)).toMatchObject({
        startsAt: read.startsAt,
        endsAt: extended.endsAt,
        applyDeadline: null,
      });

      // A source that lists exact times (CTFtime) moves the hours too.
      const exact = {
        ...event,
        listingText: "Dates: 2099-01-09T20:00:00+00:00 to 2099-01-20T20:00:00+00:00 (UTC)",
      };
      await store.refreshListingText(exact, later);
      expect(await store.getEvent(id)).toMatchObject({
        startsAt: "2099-01-09T20:00:00.000Z",
        endsAt: "2099-01-20T20:00:00.000Z",
      });
    });

    it("closes only ready scout events", async () => {
      const store = await open();
      const id = await store.insertIfNew(scouted(), now);
      if (id === null) throw new Error("not inserted");
      expect(await store.closeEvents([id], now)).toBe(0);
      await store.applyExtraction(id, update(), "ready", now);
      expect(await store.closeEvents([id], later)).toBe(1);
      expect((await store.getEvent(id))?.status).toBe("closed");
    });

    it("refreshes listing text only while pending", async () => {
      const store = await open();
      const event = scouted({ listingText: "old" });
      const id = await store.insertIfNew(event, now);
      if (id === null) throw new Error("not inserted");
      await store.refreshListingText({ ...event, listingText: "new" }, now);
      expect((await store.getEvent(id))?.listingText).toBe("new");
      await store.applyExtraction(id, update(), "ready", later);
      await store.refreshListingText({ ...event, listingText: "newer" }, later);
      expect((await store.getEvent(id))?.listingText).toBe("new");
    });

    it("caches extractions per URL and replaces them", async () => {
      const store = await open();
      const url = `https://contract.example/${tag}/page`;
      expect(await store.getExtraction(url)).toBeNull();
      const cached = {
        url,
        contentHash: "h1",
        model: "claude-haiku-5-5",
        rawJson: "{}",
        inputTokens: 100,
        outputTokens: 50,
        costUsd: 0.000035,
      };
      await store.saveExtraction(cached, now);
      expect(await store.getExtraction(url)).toEqual({ ...cached, createdAt: now.toISOString() });
      await store.saveExtraction(
        { ...cached, model: "claude-sonnet-5-5", contentHash: "h2" },
        later,
      );
      expect(await store.getExtraction(url)).toMatchObject({
        model: "claude-sonnet-5-5",
        contentHash: "h2",
      });
    });

    it("sums LLM spend as the larger of the call log and the run totals", async () => {
      const store = await open();
      const since = new Date("2099-01-10T00:00:00.000Z");
      const base = await store.llmSpendSince(since);
      const runId = await store.startRun(now);
      await store.recordLlmCall({
        runId,
        userId: null,
        purpose: "extract",
        url: `https://contract.example/${tag}/call`,
        model: "claude-haiku-5-5",
        outcome: "ok",
        inputTokens: 1000,
        outputTokens: 100,
        costUsd: 0.25,
        at: now,
      });
      expect(await store.llmSpendSince(since)).toBeCloseTo(base + 0.25);
      await store.finishRun(
        runId,
        { itemsFetched: 1, itemsNew: 1, itemsLlm: 1, costUsd: 0.5, errors: ["note"] },
        later,
      );
      // A lost call-log row can't hide spend: the run total counts too.
      expect(await store.llmSpendSince(since)).toBeGreaterThanOrEqual(base + 0.5 - 1e-9);
    });

    it("tracks a source's failure streak and resets it on success", async () => {
      const store = await open();
      const source = `${tag}-health`;
      expect(await store.recordSourceRun(source, "boom", now)).toEqual({
        consecutiveFailures: 1,
        failingSince: now.toISOString(),
      });
      expect(await store.recordSourceRun(source, "boom again", later)).toEqual({
        consecutiveFailures: 2,
        failingSince: now.toISOString(),
      });
      expect(await store.recordSourceRun(source, null, later)).toEqual({
        consecutiveFailures: 0,
        failingSince: null,
      });
    });

    it("reads the source scorecard: new scout events, their statuses, extraction costs, health", async () => {
      const store = await open();
      const { userId, accessToken } = await newUser();
      const source = `${tag}-scorecard`;
      const ready = await store.insertIfNew(scouted({ source }), now);
      const rejected = await store.insertIfNew(scouted({ source }), now);
      if (ready === null || rejected === null) throw new Error("insert failed");
      await store.applyExtraction(ready, update({ unverifiedFields: ["dates"] }), "ready", now);
      await store.applyExtraction(rejected, update(), "rejected", now);
      await store.forUser(userId, accessToken).setStatus(ready, "saved", now);
      const readyEvent = await store.getEvent(ready);
      if (readyEvent === null) throw new Error("missing");
      await store.recordLlmCall({
        runId: null,
        userId: null,
        purpose: "extract",
        url: readyEvent.canonicalUrl,
        model: "claude-haiku-5-5",
        outcome: "ok",
        inputTokens: 1000,
        outputTokens: 100,
        costUsd: 0.004,
        at: now,
      });
      await store.recordSourceRun(source, "HTTP 403", now);

      const data = await store.scorecardSince(new Date(now.getTime() - 60_000));
      const mine = data.events.filter((event) => event.source === source);
      expect(mine.map((event) => [event.id, event.status, event.unverifiedFields])).toEqual([
        [ready, "ready", ["dates"]],
        [rejected, "rejected", []],
      ]);
      expect(data.statuses.filter((row) => row.eventId === ready)).toEqual([
        { eventId: ready, status: "saved" },
      ]);
      expect(data.extractionCalls).toContainEqual({
        url: readyEvent.canonicalUrl,
        costUsd: 0.004,
      });
      expect(data.health).toContainEqual({
        name: source,
        consecutiveFailures: 1,
        failingSince: now.toISOString(),
        lastError: "HTTP 403",
      });
      // Events first seen before the window aren't counted.
      const after = await store.scorecardSince(new Date(now.getTime() + 60_000));
      expect(after.events.filter((event) => event.source === source)).toEqual([]);
    });

    it("stores settings", async () => {
      const store = await open();
      const key = `${tag}-setting`;
      expect(await store.getSetting(key)).toBeNull();
      await store.saveSetting(key, "1", now);
      await store.saveSetting(key, "2", later);
      expect(await store.getSetting(key)).toBe("2");
    });

    it("lists active cities as known city ids", async () => {
      const store = await open();
      const ids = await store.activeCityIds();
      expect(Array.isArray(ids)).toBe(true);
      for (const id of ids) expect(typeof id).toBe("string");
    });

    const input: ProfileInput = {
      displayName: "Contract Alex",
      age: 20,
      cityId: "athens",
      stage: "undergrad",
      opportunityTypes: [...OPPORTUNITY_TYPES],
      formats: ["local", "online"],
      interests: ["ai", "robotics"],
      goals: "Win a robotics competition",
      socialUrl: "https://github.com/contract",
      showGoing: true,
      digestFrequency: "weekly",
    };

    it("saves a profile once onboarded and keeps the first onboarding time", async () => {
      const store = await open();
      const { userId, accessToken } = await newUser();
      const user = store.forUser(userId, accessToken);
      expect(await user.getProfile()).toBeNull();
      expect(await store.getProfile(userId)).toBeNull();

      const saved = await user.saveProfile(input, "hash-1", now);
      expect(saved).toEqual({
        ...input,
        id: userId,
        // Computed from the profile on read, whatever hash the caller passed.
        profileHash: profileHash(input),
        onboardedAt: now.toISOString(),
      });
      const edited = await user.saveProfile({ ...input, goals: "Ship" }, "hash-2", later);
      expect(edited).toMatchObject({
        goals: "Ship",
        profileHash: profileHash({ ...input, goals: "Ship" }),
      });
      expect(edited.onboardedAt).toBe(now.toISOString());
      expect(await store.getProfile(userId)).toEqual(edited);
      expect(await user.getProfile()).toEqual(edited);
      expect(await store.onboardedUserIds()).toContain(userId);
      expect(await store.activeCityIds()).toContain("athens");
    });

    it("lists ready events that haven't ended, without internals for users", async () => {
      const store = await open();
      const { userId, accessToken } = await newUser();
      const ready = await store.insertIfNew(scouted(), now);
      const ended = await store.insertIfNew(scouted(), now);
      const pending = await store.insertIfNew(scouted(), now);
      const undated = await store.insertIfNew(scouted(), now, { origin: "link", addedBy: null });
      const tooFar = await store.insertIfNew(scouted(), now);
      const farWithDeadline = await store.insertIfNew(scouted(), now);
      if (
        ready === null ||
        ended === null ||
        pending === null ||
        undated === null ||
        tooFar === null ||
        farWithDeadline === null
      ) {
        throw new Error("insert failed");
      }
      // Starts past the 180-day window with no open application deadline: excluded.
      await store.applyExtraction(
        tooFar,
        update({
          startsAt: "2099-08-01T08:00:00.000Z",
          endsAt: "2099-08-02T08:00:00.000Z",
          applyDeadline: null,
        }),
        "ready",
        now,
      );
      // Starts past the 180-day window, but has an open application deadline: included.
      await store.applyExtraction(
        farWithDeadline,
        update({
          startsAt: "2099-08-01T08:00:00.000Z",
          endsAt: "2099-08-02T08:00:00.000Z",
          applyDeadline: "2099-02-20T21:59:59.000Z",
        }),
        "ready",
        now,
      );
      await store.applyExtraction(ready, update(), "ready", now);
      await store.applyExtraction(
        ended,
        update({
          startsAt: "2099-01-01T08:00:00.000Z",
          endsAt: "2099-01-02T08:00:00.000Z",
          applyDeadline: null,
        }),
        "ready",
        now,
      );
      await store.applyExtraction(undated, update({ startsAt: null, endsAt: null }), "ready", now);

      const ids = (await store.readyEvents(now)).map((event) => event.id);
      expect(ids).toContain(ready);
      expect(ids).toContain(undated);
      expect(ids).toContain(farWithDeadline);
      expect(ids).not.toContain(ended);
      expect(ids).not.toContain(pending);
      expect(ids).not.toContain(tooFar);

      const mine = await store.forUser(userId, accessToken).readyEvents(now);
      const event = mine.find((candidate) => candidate.id === ready);
      expect(event).toMatchObject({ title: "Contract Hack", status: "ready", city: "Athens" });
      expect(event).not.toHaveProperty("addedBy");
      expect(event).not.toHaveProperty("listingText");
      expect(event).not.toHaveProperty("dedupeHash");
      expect(mine.map((candidate) => candidate.id)).not.toContain(ended);
    });

    it("upserts scores per user, event and profile hash, storing parts and pruning old hashes", async () => {
      const store = await open();
      const { userId, accessToken } = await newUser();
      const id = await store.insertIfNew(scouted(), now);
      if (id === null) throw new Error("insert failed");
      await store.applyExtraction(id, update(), "ready", now);
      const heuristic = {
        eventId: id,
        score: 5,
        reason: null,
        parts: null,
        model: "heuristic" as const,
        profileHash: "hash-1",
        scoredAt: now.toISOString(),
      };
      await store.saveScores(userId, [heuristic]);
      const llm = {
        ...heuristic,
        score: 9,
        reason: "Robotics in Athens",
        parts: { fit: 3, payoff: 2, handsOn: 2, logistics: 2, eligible: true },
        model: "haiku" as const,
        eventHash: "event-hash-1",
      };
      await store.saveScores(userId, [{ ...llm, scoredAt: later.toISOString() }]);
      const expected = [{ ...llm, scoredAt: later.toISOString() }];
      expect(await store.scoresFor(userId)).toEqual(expected);
      expect(await store.forUser(userId, accessToken).scores()).toEqual(expected);
      expect(await store.statusesFor(userId)).toEqual(new Map());

      // Caching multiple profile hashes keeps up to 3 most recently scored hashes and prunes older ones.
      const t2 = new Date(later.getTime() + 1_000).toISOString();
      const t3 = new Date(later.getTime() + 2_000).toISOString();
      const t4 = new Date(later.getTime() + 3_000).toISOString();
      await store.saveScores(userId, [{ ...llm, profileHash: "hash-2", scoredAt: t2 }]);
      await store.saveScores(userId, [{ ...llm, profileHash: "hash-3", scoredAt: t3 }]);
      expect((await store.scoresFor(userId)).map((s) => s.profileHash).sort()).toEqual([
        "hash-1",
        "hash-2",
        "hash-3",
      ]);
      await store.saveScores(userId, [{ ...llm, profileHash: "hash-4", scoredAt: t4 }]);
      expect((await store.scoresFor(userId)).map((s) => s.profileHash).sort()).toEqual([
        "hash-2",
        "hash-3",
        "hash-4",
      ]);
    });

    it("merges a duplicate listing into the kept copy, moving users' statuses", async () => {
      const store = await open();
      const alex = await newUser();
      const sam = await newUser();
      const ids = await Promise.all([
        store.insertIfNew(scouted(), now),
        store.insertIfNew(scouted(), now),
        store.insertIfNew(scouted(), now, { origin: "link" }),
      ]);
      const [keep, drop, link] = ids;
      if (keep == null || drop == null || link == null) throw new Error("insert failed");
      for (const id of [keep, drop, link]) await store.applyExtraction(id, update(), "ready", now);
      const asAlex = store.forUser(alex.userId, alex.accessToken);
      const asSam = store.forUser(sam.userId, sam.accessToken);
      // Alex went to the copy that goes; Sam saved both, and dismissed nothing.
      await asAlex.setStatus(drop, "going", now);
      await asSam.setStatus(drop, "dismissed", now);
      await asSam.setStatus(keep, "saved", now);
      // Alex pasted the dropped copy's page; Sam's watched source found both.
      await store.addUserLink(alex.userId, drop, now);
      await store.addUserLink(sam.userId, drop, now);
      await store.addUserLink(sam.userId, keep, now, { viaSource: true });
      await store.recordDigest(
        alex.userId,
        { kind: "manual", eventIds: [drop], resendId: null, status: "logged" },
        now,
      );

      // Only ready scout events merge, never into themselves.
      expect(await store.mergeDuplicate(drop, drop, later)).toBe(false);
      expect(await store.mergeDuplicate(link, keep, later)).toBe(false);
      expect(await store.mergeDuplicate(drop, link, later)).toBe(false);
      expect(await store.keptCopyOf(drop)).toBeNull();

      expect(await store.mergeDuplicate(drop, keep, later)).toBe(true);
      expect((await store.getEvent(drop))?.status).toBe("duplicate");
      expect((await store.keptCopyOf(drop))?.id).toBe(keep);
      expect(await store.keptCopyOf(keep)).toBeNull();
      expect((await store.readyEvents(now)).map((event) => event.id)).not.toContain(drop);
      // Alex's Going moved over; Sam keeps the status already on the kept copy.
      expect((await asAlex.statuses()).get(keep)).toBe("going");
      expect((await asAlex.statuses()).has(drop)).toBe(false);
      expect((await asSam.statuses()).get(keep)).toBe("saved");
      expect((await asSam.statuses()).has(drop)).toBe(false);
      // Links follow the event (a pasted link wins); emailed once counts for the kept copy.
      expect(await store.linkEventIdsFor(alex.userId)).toEqual(new Set([keep]));
      expect(await store.linkEventIdsFor(sam.userId)).toEqual(new Set([keep]));
      expect(await store.sourceEventIdsFor(sam.userId)).toEqual(new Set());
      const [digest] = await store.digestsSince(alex.userId, now);
      expect(digest?.eventIds).toEqual([drop, keep]);
      // Nobody can set a status on the merged copy any more.
      expect(await asAlex.setStatus(drop, "saved", later)).toBe(false);
      // A duplicate is a tombstone: merging it again does nothing, and the scout can't re-add it.
      expect(await store.mergeDuplicate(drop, keep, later)).toBe(false);
      const dropped = await store.getEvent(drop);
      if (dropped === null) throw new Error("missing");
      expect(await store.insertIfNew({ ...dropped, dedupeHash: null }, later)).toBeNull();
    });

    it("closes ready events once their stored closing time passes", async () => {
      const store = await open();
      const id = await store.insertIfNew(scouted(), now);
      if (id === null) throw new Error("insert failed");
      await store.applyExtraction(id, update(), "ready", now, { closesAt: later.toISOString() });
      expect(await store.closeExpired(now)).toBe(0);
      expect((await store.getEvent(id))?.status).toBe("ready");
      expect(await store.closeExpired(new Date(later.getTime() + 1000))).toBe(1);
      expect((await store.getEvent(id))?.status).toBe("closed");
      // A later extraction with real dates clears it (null), so nothing closes it this way.
      const other = await store.insertIfNew(scouted(), now);
      if (other === null) throw new Error("insert failed");
      await store.applyExtraction(other, update(), "ready", now, { closesAt: now.toISOString() });
      await store.requeueForExtraction([other], now);
      await store.applyExtraction(other, update(), "ready", now, { closesAt: null });
      expect(await store.closeExpired(later)).toBe(0);
    });

    it("rolls up the first high score per user/event with the current reaction for stats", async () => {
      const store = await open();
      const { userId, accessToken } = await newUser();
      const id = await store.insertIfNew(scouted(), now);
      if (id === null) throw new Error("insert failed");
      expect((await store.getEvent(id))?.ratedAt).toBeUndefined();
      await store.applyExtraction(id, update(), "ready", now);
      // Marks the event as rated, so --reextract doesn't pick it first again.
      expect((await store.getEvent(id))?.ratedAt).toBe(now.toISOString());
      // Revalidation re-checks the old answer: the event keeps its rated time.
      await store.requeueForExtraction([id], later);
      await store.applyExtraction(id, update(), "ready", later, { keepRatedAt: true });
      expect((await store.getEvent(id))?.ratedAt).toBe(now.toISOString());
      const high = {
        eventId: id,
        score: 9,
        reason: "Robotics in Athens",
        parts: { fit: 3, payoff: 2, handsOn: 2, logistics: 2, eligible: true },
        model: "haiku" as const,
        profileHash: "quality-1",
        scoredAt: now.toISOString(),
      };
      await store.saveScores(userId, [
        high,
        { ...high, profileHash: "quality-2", scoredAt: later.toISOString() },
        { ...high, score: 7, profileHash: "quality-low", scoredAt: later.toISOString() },
      ]);
      await store.forUser(userId, accessToken).setStatus(id, "going", later);
      const account = store.forUser(userId, accessToken);
      const start = new Date(0);
      const before = await store.recommendationStats(start);
      await account.recordRecommendations([id, id], [], now);
      await account.recordRecommendations([id], [id], later);
      expect(await store.recommendationStats(start)).toEqual({
        seen: before.seen + 1,
        opened: before.opened + 1,
        going: before.going + 1,
        saved: before.saved,
      });
      const rows = (await store.scoreQualitySince(now)).filter(
        (row) => row.userId === userId && row.eventId === id,
      );
      expect(rows).toEqual([
        {
          userId,
          eventId: id,
          score: 9,
          scoredAt: now.toISOString(),
          status: "going",
        },
      ]);
      // A re-score overwrites scored_at but keeps the first time: it is not a new high score.
      await store.saveScores(userId, [{ ...high, scoredAt: later.toISOString() }]);
      const again = (await store.scoreQualitySince(now)).filter(
        (row) => row.userId === userId && row.eventId === id,
      );
      expect(again.map((row) => row.scoredAt)).toEqual([now.toISOString()]);
      const sinceLater = (await store.scoreQualitySince(later)).filter(
        (row) => row.userId === userId && row.eventId === id,
      );
      expect(sinceLater).toEqual([]);
    });

    it("sets, changes, clears and bulk-hides dismissed statuses on ready events only", async () => {
      const store = await open();
      const { userId, accessToken } = await newUser();
      const ready = await store.insertIfNew(scouted(), now);
      const second = await store.insertIfNew(scouted({ sourceId: `${tag}-status-second` }), now);
      const pending = await store.insertIfNew(scouted({ sourceId: `${tag}-status-pending` }), now);
      if (ready === null || second === null || pending === null) throw new Error("insert failed");
      await store.applyExtraction(ready, update(), "ready", now);
      await store.applyExtraction(second, update(), "ready", now);
      const mine = store.forUser(userId, accessToken);

      expect(await mine.setStatus(ready, "saved", now)).toBe(true);
      expect(await mine.setStatus(ready, "going", later)).toBe(true);
      expect(await mine.statuses()).toEqual(new Map([[ready, "going"]]));
      expect(await store.statusesFor(userId)).toEqual(new Map([[ready, "going"]]));
      expect(await mine.setStatus(ready, "dismissed", later)).toBe(true);
      expect(await mine.setStatus(second, "saved", later)).toBe(true);
      expect(await mine.clearDismissed(later)).toBe(1);
      expect(await mine.statuses()).toEqual(
        new Map([
          [ready, "hidden"],
          [second, "saved"],
        ]),
      );
      expect(await mine.setStatus(ready, null, later)).toBe(true);
      expect(await mine.setStatus(second, null, later)).toBe(true);
      expect(await mine.statuses()).toEqual(new Map());
      expect(await mine.setStatus(pending, "saved", now)).toBe(false);
      expect(await mine.statuses()).toEqual(new Map());
    });

    it("keeps link events off the scout's extraction queue until the scout lists them", async () => {
      const store = await open();
      const link = scouted();
      const id = await store.insertIfNew(link, now, { origin: "link" });
      if (id === null) throw new Error("insert failed");
      const queued = async () =>
        (await store.eventsPendingExtraction(now, 1000)).map((event) => event.id);
      expect(await queued()).not.toContain(id);
      await store.promoteToScout(link.canonicalUrl, later);
      expect((await store.getEvent(id))?.origin).toBe("scout");
      expect(await queued()).toContain(id);
    });

    it("shows a link event only to the users who added it", async () => {
      const store = await open();
      const alex = await newUser();
      const sam = await newUser();
      const id = await store.insertIfNew(scouted(), now, { origin: "link", addedBy: alex.userId });
      if (id === null) throw new Error("insert failed");
      await store.applyExtraction(id, update(), "ready", now);
      await store.addUserLink(alex.userId, id, now);
      const asAlex = store.forUser(alex.userId, alex.accessToken);
      const asSam = store.forUser(sam.userId, sam.accessToken);
      await asAlex.saveProfile(input, "h", now);
      await asAlex.setStatus(id, "going", now);

      expect((await asAlex.readyEvents(now)).map((event) => event.id)).toContain(id);
      expect((await asSam.readyEvents(now)).map((event) => event.id)).not.toContain(id);
      expect(await asSam.setStatus(id, "going", now)).toBe(false);
      expect(await asSam.goers(id)).toEqual([]);
      expect(await asSam.goingCounts([id])).toEqual(new Map());
      expect(await asAlex.goingCounts([id])).toEqual(new Map([[id, 1]]));
    });

    it("finds an event by canonical URL in any status", async () => {
      const store = await open();
      const event = scouted();
      const id = await store.insertIfNew(event, now, { origin: "link" });
      expect((await store.eventByUrl(event.canonicalUrl))?.id).toBe(id);
      expect(await store.eventByUrl(`${event.canonicalUrl}/missing`)).toBeNull();
    });

    it("lists and counts opted-in goers only, and the user's link events", async () => {
      const store = await open();
      const alex = await newUser();
      const quiet = await newUser();
      const sam = await newUser();
      const ready = await store.insertIfNew(scouted(), now);
      const other = await store.insertIfNew(scouted(), now);
      if (ready === null || other === null) throw new Error("insert failed");
      await store.applyExtraction(ready, update(), "ready", now);
      await store.applyExtraction(other, update(), "ready", now);
      const asAlex = store.forUser(alex.userId, alex.accessToken);
      const asQuiet = store.forUser(quiet.userId, quiet.accessToken);
      const asSam = store.forUser(sam.userId, sam.accessToken);
      await asAlex.saveProfile(input, "hash-1", now);
      await asQuiet.saveProfile({ ...input, displayName: "Quiet", showGoing: false }, "h", now);
      await asSam.saveProfile({ ...input, displayName: "Sam", socialUrl: null }, "h", now);

      await asAlex.setStatus(ready, "going", now);
      await asQuiet.setStatus(ready, "going", now);
      await asSam.setStatus(ready, "saved", now);
      expect(await asSam.goingCounts([ready, other])).toEqual(new Map([[ready, 1]]));
      expect(await asSam.goers(ready)).toEqual([
        { displayName: "Contract Alex", socialUrl: "https://github.com/contract" },
      ]);
      expect(await asSam.goers(other)).toEqual([]);
      expect(await asSam.goingCounts([])).toEqual(new Map());

      await asSam.setStatus(ready, "going", later);
      expect(await asAlex.goingCounts([ready])).toEqual(new Map([[ready, 2]]));
      expect((await asAlex.goers(ready)).map((goer) => goer.displayName)).toEqual([
        "Contract Alex",
        "Sam",
      ]);

      expect(await asAlex.linkEventIds()).toEqual(new Set());
      await store.addUserLink(alex.userId, ready, now);
      await store.addUserLink(alex.userId, ready, later);
      expect(await asAlex.linkEventIds()).toEqual(new Set([ready]));
      expect(await store.linkEventIdsFor(alex.userId)).toEqual(new Set([ready]));
      expect(await asSam.linkEventIds()).toEqual(new Set());
    });

    it("records digests newest first and turns digests off without touching the profile hash", async () => {
      const store = await open();
      const { userId, accessToken, email } = await newUser();
      expect(await store.userEmail(userId)).toBe(email);
      await store.forUser(userId, accessToken).saveProfile(input, "hash-d", now);
      expect(await store.digestsSince(userId, now)).toEqual([]);
      await store.recordDigest(
        userId,
        { kind: "scheduled", eventIds: [1, 2], resendId: "re_1", status: "sent" },
        now,
      );
      await store.recordDigest(
        userId,
        { kind: "manual", eventIds: [], resendId: null, status: "failed" },
        later,
      );
      expect(await store.digestsSince(userId, now)).toEqual([
        {
          kind: "manual",
          eventIds: [],
          resendId: null,
          status: "failed",
          sentAt: later.toISOString(),
        },
        {
          kind: "scheduled",
          eventIds: [1, 2],
          resendId: "re_1",
          status: "sent",
          sentAt: now.toISOString(),
        },
      ]);
      expect(await store.digestsSince(userId, later)).toHaveLength(1);

      await store.setDigestFrequency(userId, "off");
      expect(await store.getProfile(userId)).toMatchObject({
        digestFrequency: "off",
        profileHash: profileHash(input),
        goals: input.goals,
      });
    });

    it("reserves paid LLM calls atomically and settles them at real cost", async () => {
      const store = await open();
      const { userId } = await newUser();
      // Its own day: the spend test's run totals (also counted by llmSpendSince) start at the shared `now`.
      const now = new Date("2099-01-11T09:00:00.000Z");
      const base = await store.llmSpendSince(now);
      const call = {
        runId: null,
        userId,
        purpose: "score" as const,
        url: `lineup:score/${tag}/reservation`,
        model: "claude-haiku-5-5",
        costUsd: 0.4,
        at: now,
      };
      const limits = {
        daily: { since: now, limit: 1, interactiveOnly: true },
        monthly: { since: now, budgetUsd: base + 0.45 },
      };
      const first = await store.reserveLlmCall(call, limits);
      expect(first).toMatchObject({ ok: true });
      const overBudget = await store.reserveLlmCall(
        { ...call, url: `${call.url}/second` },
        { monthly: limits.monthly },
      );
      expect(overBudget).toEqual({ ok: false, reason: "budget" });
      if (!first.ok) throw new Error("reservation failed");
      await store.settleLlmCall(first.id, "ok", { inputTokens: 10, outputTokens: 5 }, 0.1);
      expect(await store.llmSpendSince(now)).toBeCloseTo(base + 0.1);
      const overDaily = await store.reserveLlmCall(
        { ...call, url: `${call.url}/third` },
        { daily: limits.daily, monthly: { since: now, budgetUsd: base + 100 } },
      );
      expect(overDaily).toEqual({ ok: false, reason: "daily_cap" });
      expect(await store.llmCallsSince(userId, "score", now, { interactiveOnly: true })).toBe(1);
    });

    it("records each user's active days once and reads them back from a day on", async () => {
      const store = await open();
      const first = await newUser();
      const second = await newUser();
      await store.recordActivity(first.userId, "2099-01-09");
      await store.recordActivity(first.userId, "2099-01-10");
      await store.recordActivity(first.userId, "2099-01-10");
      await store.recordActivity(second.userId, "2099-01-10");
      const mine = (rows: { userId: string }[]) =>
        rows.filter((row) => row.userId === first.userId || row.userId === second.userId);
      expect(mine(await store.activitySince("2099-01-09"))).toEqual([
        { userId: first.userId, day: "2099-01-09" },
        ...[
          { userId: first.userId, day: "2099-01-10" },
          { userId: second.userId, day: "2099-01-10" },
        ].sort((a, b) => a.userId.localeCompare(b.userId)),
      ]);
      expect(mine(await store.activitySince("2099-01-10"))).toHaveLength(2);
    });

    it("counts a user's LLM calls by purpose since a time", async () => {
      const store = await open();
      const { userId } = await newUser();
      const call = {
        runId: null,
        userId,
        purpose: "score" as const,
        url: `lineup:score/${tag}`,
        model: "claude-haiku-5-5",
        outcome: "ok",
        inputTokens: 1,
        outputTokens: 1,
        costUsd: 0,
        at: now,
      };
      await store.recordLlmCall(call);
      await store.recordLlmCall({ ...call, at: later });
      await store.recordLlmCall({ ...call, purpose: "extract" });
      const runId = await store.startRun(now);
      await store.recordLlmCall({ ...call, runId, at: later });
      expect(await store.llmCallsSince(userId, "score", now)).toBe(3);
      expect(await store.llmCallsSince(userId, "score", now, { interactiveOnly: true })).toBe(2);
      expect(await store.llmCallsSince(userId, "score", later, { interactiveOnly: true })).toBe(1);
      expect(await store.llmCallsSince(userId, "extract", now)).toBe(1);
    });

    it("deduplicates custom sources across watchers and lets each user remove their own", async () => {
      const store = await open();
      const first = await newUser();
      const second = await newUser();
      const url = `https://example.test/announcements/${tag}`;
      const created = await store.upsertCustomSource(
        {
          canonicalUrl: url,
          fetchUrl: `https://www.example.test/announcements/${tag}/`,
          kind: "page",
          title: "AUEB Announcements",
          contentHash: "hash-a",
          seenUrls: ["https://example.test/a"],
          lastCheckedAt: now,
        },
        now,
      );
      expect(await store.customSourceByUrl(url)).toMatchObject({
        id: created.id,
        fetchUrl: `https://www.example.test/announcements/${tag}/`,
        title: "AUEB Announcements",
      });
      expect(await store.addUserSource(first.userId, created.id, now)).toBe("added");
      expect(await store.addUserSource(first.userId, created.id, now)).toBe("exists");
      expect(await store.addUserSource(second.userId, created.id, later)).toBe("added");

      const firstWatched = await store.forUser(first.userId, first.accessToken).watchedSources();
      expect(firstWatched.map((s) => s.id)).toEqual([created.id]);
      expect((await store.userIdsWatchingSource(created.id)).sort()).toEqual(
        [first.userId, second.userId].sort(),
      );
      expect((await store.activeCustomSources()).map((s) => s.id)).toContain(created.id);

      // Removing for first user leaves second user watching; removing both stops polling it.
      expect(
        await store.forUser(first.userId, first.accessToken).removeUserSource(created.id),
      ).toBe(true);
      expect(await store.forUser(first.userId, first.accessToken).watchedSources()).toEqual([]);
      expect(await store.userIdsWatchingSource(created.id)).toEqual([second.userId]);
      expect(
        await store.forUser(second.userId, second.accessToken).removeUserSource(created.id),
      ).toBe(true);
      expect((await store.activeCustomSources()).map((s) => s.id)).not.toContain(created.id);
    });

    it("reserves Firecrawl quota atomically under per-user and monthly caps", async () => {
      const store = await open();
      if (store.takeFirecrawlQuota === undefined) throw new Error("missing takeFirecrawlQuota");
      const mKey = `${tag}-fc-month`;
      const u1Key = `${tag}-fc-u1`;
      const u2Key = `${tag}-fc-u2`;
      expect(await store.takeFirecrawlQuota(mKey, 2, now, { key: u1Key, limit: 1 })).toEqual({
        allowed: true,
        cap: null,
        monthCount: 1,
      });
      // Same user hits per-user cap; monthly count does not advance.
      expect(await store.takeFirecrawlQuota(mKey, 2, now, { key: u1Key, limit: 1 })).toEqual({
        allowed: false,
        cap: "user",
        monthCount: 1,
      });
      // Another user takes the remaining monthly slot; next call hits monthly cap.
      expect(await store.takeFirecrawlQuota(mKey, 2, now, { key: u2Key, limit: 2 })).toEqual({
        allowed: true,
        cap: null,
        monthCount: 2,
      });
      expect(await store.takeFirecrawlQuota(mKey, 2, now, { key: u2Key, limit: 2 })).toEqual({
        allowed: false,
        cap: "month",
        monthCount: 2,
      });
    });
  });
}
