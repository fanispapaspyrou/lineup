import { describe, expect, it } from "vitest";
import { OPPORTUNITY_TYPES, type Profile, type ProfileInput } from "../../src/shared/profile.js";
import { NO_DETAILS } from "../pipeline/types.js";
import { profileHash } from "../scoring/match.js";
import { MemoryStore } from "../store/memory.js";
import type { DigestRecord, PublicEvent, UserScore } from "../store/store.js";
import {
  digestPicks,
  mailFromEnv,
  MAX_DIGEST_EVENTS,
  renderDigest,
  savedDeadlineReminders,
  scheduledDigestDue,
  sendDigest,
  sendDueDigests,
  sendNowAllowed,
  seenEventIds,
  unsubscribeToken,
  verifyUnsubscribeToken,
  type DigestDeps,
} from "./digest.js";
import { OutboxMailer, type Mailer } from "./mailer.js";

const now = new Date("2026-12-07T06:00:00.000Z"); // Monday 08:00 in Athens
const USER = "6f1c2b9e-3d4a-4f5b-8c7d-1e2f3a4b5c6d";
const SECRET = "test-secret-at-least-16";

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

const input: ProfileInput = {
  displayName: "Alex",
  age: null,
  cityId: "athens",
  stage: null,
  opportunityTypes: [...OPPORTUNITY_TYPES],
  formats: ["local", "online"],
  interests: ["ai", "robotics"],
  goals: "Win a robotics competition",
  socialUrl: null,
  showGoing: false,
  digestFrequency: "weekly",
};
const hash = profileHash(input);
const profile: Profile = { ...input, id: USER, profileHash: hash, onboardedAt: now.toISOString() };

function score(eventId: number, value: number, overrides: Partial<UserScore> = {}): UserScore {
  return {
    eventId,
    score: value,
    reason: `Reason ${String(eventId)}`,
    model: "haiku",
    profileHash: hash,
    scoredAt: now.toISOString(),
    ...overrides,
  };
}

function digest(overrides: Partial<DigestRecord>): DigestRecord {
  return {
    kind: "scheduled",
    eventIds: [],
    resendId: null,
    status: "sent",
    sentAt: now.toISOString(),
    ...overrides,
  };
}

describe("unsubscribe tokens", () => {
  it("round-trips and rejects forged or malformed tokens", () => {
    const token = unsubscribeToken(SECRET, USER);
    expect(verifyUnsubscribeToken(SECRET, token)).toBe(USER);
    expect(verifyUnsubscribeToken("another-secret-16chars", token)).toBeNull();
    const other = "00000000-0000-4000-8000-000000000000";
    expect(verifyUnsubscribeToken(SECRET, `${other}.${token.split(".")[1] ?? ""}`)).toBeNull();
    expect(verifyUnsubscribeToken(SECRET, "")).toBeNull();
    expect(verifyUnsubscribeToken(SECRET, `not-a-uuid.${token.split(".")[1] ?? ""}`)).toBeNull();
    expect(verifyUnsubscribeToken(SECRET, `${token}.extra`)).toBeNull();
  });
});

describe("digestPicks", () => {
  const events = [
    event({ id: 1, title: "A" }),
    event({ id: 2, title: "B" }),
    event({ id: 3, title: "C" }),
    event({ id: 4, title: "D" }),
    event({ id: 5, title: "E" }),
    event({ id: 6, title: "F", locationText: "Berlin, Germany" }),
    event({ id: 7, title: "G" }),
  ];
  it("takes fresh 8+ LLM scores the user hasn't seen, best first", () => {
    const scores = [
      score(1, 8),
      score(2, 9),
      score(3, 7), // below 8
      score(4, 10, { model: "heuristic", reason: null }), // never a digest pick
      score(5, 9, { profileHash: "stale" }), // made for an older profile
      score(6, 10), // abroad and travel is off: hidden in the feed, so not mailed
      score(7, 9),
    ];
    const picks = digestPicks(profile, events, new Map([[7, "dismissed"]]), scores, new Set(), now);
    expect(picks.map((pick) => [pick.event.title, pick.score])).toEqual([
      ["B", 9],
      ["A", 8],
    ]);
    expect(
      digestPicks(profile, events, new Map(), scores, new Set([2]), now).map((p) => p.event.id),
    ).toEqual([7, 1]);
  });

  it("caps a digest at a short list", () => {
    const many = Array.from({ length: 15 }, (_, index) => event({ id: index + 1 }));
    const picks = digestPicks(
      profile,
      many,
      new Map(),
      many.map((e) => score(e.id, 9)),
      new Set(),
      now,
    );
    expect(picks).toHaveLength(MAX_DIGEST_EVENTS);
  });

  it("treats only delivered (or owner-only logged) digests as seen", () => {
    expect([
      ...seenEventIds([
        digest({ eventIds: [1] }),
        digest({ eventIds: [2], status: "logged" }),
        digest({ eventIds: [3], status: "failed" }),
      ]),
    ]).toEqual([1, 2]);
  });
});

describe("scheduledDigestDue", () => {
  const hoursAgo = (hours: number) => new Date(now.getTime() - hours * 3_600_000).toISOString();
  it("never sends when digests are off", () => {
    expect(scheduledDigestDue({ ...profile, digestFrequency: "off" }, [], now)).toBe(false);
  });

  it("sends daily at most once per ~day, and retries after a failure", () => {
    const daily = { ...profile, digestFrequency: "daily" as const };
    expect(scheduledDigestDue(daily, [], now)).toBe(true);
    expect(scheduledDigestDue(daily, [digest({ sentAt: hoursAgo(10) })], now)).toBe(false);
    expect(scheduledDigestDue(daily, [digest({ sentAt: hoursAgo(21) })], now)).toBe(true);
    expect(
      scheduledDigestDue(daily, [digest({ sentAt: hoursAgo(2), status: "failed" })], now),
    ).toBe(true);
    // Send now doesn't push the scheduled one back.
    expect(scheduledDigestDue(daily, [digest({ sentAt: hoursAgo(1), kind: "manual" })], now)).toBe(
      true,
    );
  });

  it("sends weekly on Monday in the user's own city", () => {
    expect(scheduledDigestDue(profile, [], now)).toBe(true);
    expect(scheduledDigestDue(profile, [digest({ sentAt: hoursAgo(3) })], now)).toBe(false);
    expect(scheduledDigestDue(profile, [digest({ sentAt: hoursAgo(24 * 7) })], now)).toBe(true);
    // Sunday 23:00 UTC is Monday 01:00 in Athens (due), still Sunday in UTC/anywhere (not yet).
    const sundayLateUtc = new Date("2026-12-06T23:00:00.000Z");
    expect(scheduledDigestDue(profile, [], sundayLateUtc)).toBe(true);
    expect(scheduledDigestDue({ ...profile, cityId: null }, [], sundayLateUtc)).toBe(false);
    // Tuesday in Athens.
    expect(scheduledDigestDue(profile, [], new Date("2026-12-08T06:00:00.000Z"))).toBe(false);
  });
});

describe("savedDeadlineReminders", () => {
  it("picks saved opportunities closing within 7 days, soonest first", () => {
    const soon = event({
      id: 10,
      title: "Erasmus Call",
      applyDeadline: "2026-12-10T21:59:59.000Z",
    });
    const sooner = event({
      id: 11,
      title: "CERN Summer",
      applyDeadline: "2026-12-08T21:59:59.000Z",
    });
    const far = event({ id: 12, title: "Far Call", applyDeadline: "2027-01-15T21:59:59.000Z" });
    const unsaved = event({ id: 13, title: "Unsaved", applyDeadline: "2026-12-08T21:59:59.000Z" });
    const statuses = new Map<number, "saved" | "going">([
      [10, "saved"],
      [11, "saved"],
      [12, "saved"],
      [13, "going"],
    ]);
    const due = savedDeadlineReminders([soon, sooner, far, unsaved], statuses, now);
    expect(due.map((item) => item.id)).toEqual([11, 10]);

    const message = renderDigest(
      "Alex",
      [],
      "https://www.meetlineup.app",
      "https://www.meetlineup.app/api/unsubscribe?token=t",
      due,
    );
    expect(message.subject).toBe("2 saved deadlines closing soon");
    expect(message.html).toContain("Closing soon from your Saved list");
    expect(message.text).toContain("CERN Summer");
  });
});

describe("renderDigest", () => {
  it("escapes event text, links only http(s), and carries one-click unsubscribe", () => {
    const message = renderDigest(
      "Alex <script>",
      [
        {
          event: event({ title: "<b>Hack</b> & co", registerUrl: "javascript:alert(1)" }),
          score: 9,
          reason: `Fits "you"`,
        },
      ],
      "https://www.meetlineup.app",
      "https://www.meetlineup.app/api/unsubscribe?token=t",
    );
    expect(message.subject).toBe("1 opportunity that fits you: <b>Hack</b> & co");
    expect(message.html).toContain("&lt;b&gt;Hack&lt;/b&gt; &amp; co");
    expect(message.html).toContain("Alex &lt;script&gt;");
    expect(message.html).toContain("Fits &quot;you&quot;");
    expect(message.html).not.toContain("javascript:");
    expect(message.html).toContain('href="https://www.meetlineup.app/app"');
    expect(message.text).toContain("9/10  <b>Hack</b> & co");
    expect(message.headers).toEqual({
      "List-Unsubscribe": "<https://www.meetlineup.app/api/unsubscribe?token=t>",
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    });
  });
});

describe("mailFromEnv", () => {
  it("names what's missing and defaults to owner-only", () => {
    expect(mailFromEnv({})).toEqual({
      error: "missing RESEND_API_KEY, RESEND_FROM, UNSUBSCRIBE_SECRET (16+ chars)",
    });
    const mail = mailFromEnv({
      RESEND_API_KEY: "re_x",
      RESEND_FROM: "Lineup <digest@meetlineup.app>",
      UNSUBSCRIBE_SECRET: SECRET,
      OWNER_EMAIL: " owner@example.test ",
      APP_URL: "https://www.meetlineup.app/",
    });
    expect(mail).toMatchObject({
      config: {
        mode: "owner-only",
        ownerEmail: "owner@example.test",
        appUrl: "https://www.meetlineup.app",
      },
    });
  });
});

/** A store with Alex onboarded and two 8+ events (9 and 8) plus a 6. */
async function seeded(): Promise<{ store: MemoryStore; ids: number[] }> {
  const store = new MemoryStore();
  const ids: number[] = [];
  for (const [index, title] of ["Top", "Second", "Lower"].entries()) {
    const base = {
      startsAt: "2027-01-10T08:00:00.000Z",
      endsAt: "2027-01-11T18:00:00.000Z",
      timezone: "Europe/Athens",
      locationText: "Athens, Greece",
      isOnline: false,
      organiser: null,
      accessType: "open" as const,
      registerUrl: null,
      prizes: null,
      tags: ["robotics"],
      unverifiedFields: [],
    };
    const id = await store.insertIfNew(
      {
        ...base,
        source: "test",
        sourceId: String(index),
        canonicalUrl: `https://example.test/${String(index)}`,
        dedupeHash: null,
        title,
        type: "hackathon",
        scoutedCityId: null,
      },
      now,
    );
    if (id === null) throw new Error("insert failed");
    await store.applyExtraction(id, { ...NO_DETAILS, ...base }, "ready", now);
    ids.push(id);
  }
  store.putProfile(USER, input, hash, now);
  store.setUserEmail(USER, "alex@example.test");
  await store.saveScores(USER, [
    score(ids[0] ?? 0, 9),
    score(ids[1] ?? 0, 8),
    score(ids[2] ?? 0, 6),
  ]);
  return { store, ids };
}

function depsFor(store: MemoryStore, mailer: Mailer, overrides: Partial<DigestDeps["mail"]> = {}) {
  return {
    store,
    mailer,
    now: () => now,
    mail: {
      mode: "all" as const,
      ownerEmail: null,
      unsubscribeSecret: SECRET,
      appUrl: "https://www.meetlineup.app",
      ...overrides,
    },
  } satisfies DigestDeps;
}

describe("sendDigest", () => {
  it("mails new 8+ matches once, then has nothing new", async () => {
    const { store, ids } = await seeded();
    const outbox = new OutboxMailer();
    const deps = depsFor(store, outbox);
    expect(await sendDigest(deps, USER, "manual")).toEqual({
      status: "sent",
      eventIds: [ids[0], ids[1]],
    });
    expect(outbox.sent).toHaveLength(1);
    const [message] = outbox.sent;
    expect(message?.to).toBe("alex@example.test");
    expect(message?.html).toContain("Top");
    expect(message?.html).not.toContain("Lower");
    const link = /token=([^"&\s>]+)/.exec(message?.text ?? "")?.[1] ?? "";
    expect(verifyUnsubscribeToken(SECRET, decodeURIComponent(link))).toBe(USER);
    expect(await store.digestsSince(USER, new Date(0))).toMatchObject([
      { kind: "manual", status: "sent", resendId: "outbox-1" },
    ]);

    expect(await sendDigest(deps, USER, "manual")).toEqual({ status: "empty" });
    expect(outbox.sent).toHaveLength(1);
  });

  it("only logs other users' digests while mail is owner-only", async () => {
    const { store } = await seeded();
    const outbox = new OutboxMailer();
    const outcome = await sendDigest(
      depsFor(store, outbox, { mode: "owner-only", ownerEmail: "owner@example.test" }),
      USER,
      "scheduled",
    );
    expect(outcome.status).toBe("logged");
    expect(outbox.sent).toHaveLength(0);
    const owner = await sendDigest(
      depsFor(store, outbox, { mode: "owner-only", ownerEmail: "ALEX@example.test" }),
      USER,
      "manual",
    );
    // The logged digest already covered these events.
    expect(owner).toEqual({ status: "empty" });
  });

  it("records a failed send and retries it next time", async () => {
    const { store } = await seeded();
    const down: Mailer = { send: () => Promise.reject(new Error("resend 500")) };
    expect(await sendDigest(depsFor(store, down), USER, "scheduled")).toMatchObject({
      status: "failed",
      error: "resend 500",
    });
    const outbox = new OutboxMailer();
    expect((await sendDigest(depsFor(store, outbox), USER, "scheduled")).status).toBe("sent");
  });

  it("never reports a mail Resend accepted as failed, even without a message id", async () => {
    const { store } = await seeded();
    const noId: Mailer = { send: () => Promise.resolve(null) };
    expect((await sendDigest(depsFor(store, noId), USER, "scheduled")).status).toBe("sent");
    expect(await store.digestsSince(USER, new Date(0))).toMatchObject([
      { status: "sent", resendId: null },
    ]);
  });

  it("doesn't count refused sends against the Send now cap", async () => {
    const { store } = await seeded();
    for (let index = 0; index < 5; index++)
      await store.recordDigest(
        USER,
        { kind: "manual", eventIds: [1], resendId: null, status: "failed" },
        now,
      );
    expect(await sendNowAllowed(store, USER, now)).toBe(true);
  });

  it("limits Send now to 3 an hour", async () => {
    const { store } = await seeded();
    for (let index = 0; index < 3; index++) {
      expect(await sendNowAllowed(store, USER, now)).toBe(true);
      await store.recordDigest(
        USER,
        { kind: "manual", eventIds: [], resendId: null, status: "sent" },
        now,
      );
    }
    expect(await sendNowAllowed(store, USER, now)).toBe(false);
    expect(await sendNowAllowed(store, "6f1c2b9e-0000-4f5b-8c7d-1e2f3a4b5c6d", now)).toBe(true);
    expect(await sendNowAllowed(store, USER, new Date(now.getTime() + 3_600_001))).toBe(true);
  });
});

describe("sendDueDigests", () => {
  it("sends due digests and skips users who are off or already served", async () => {
    const { store } = await seeded();
    const outbox = new OutboxMailer();
    const deps = depsFor(store, outbox);
    expect(await sendDueDigests(deps)).toEqual({
      due: 1,
      sent: 1,
      logged: 0,
      empty: 0,
      failed: 0,
      errors: [],
    });
    // The next run (the backup cron) owes nothing this week.
    expect((await sendDueDigests(deps)).due).toBe(0);
    await store.setDigestFrequency(USER, "off");
    expect((await store.getProfile(USER))?.digestFrequency).toBe("off");
  });
});
