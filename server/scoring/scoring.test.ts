import { describe, expect, it } from "vitest";
import { parseEligibility } from "../pipeline/eligibility.js";
import { guessType } from "../pipeline/sources/feed.js";
import { OPPORTUNITY_TYPES, type Profile } from "../../src/shared/profile.js";
import { LlmError, type LlmClient, type LlmRequest, type LlmResponse } from "../pipeline/llm.js";
import { NO_DETAILS } from "../pipeline/types.js";
import { MemoryStore } from "../store/memory.js";
import type { PublicEvent } from "../store/store.js";
import { buildFeed, matchesFormat, type FeedQuery } from "./feed.js";
import {
  heuristicScore,
  inWindow,
  interestMatches,
  isCandidate,
  profileHash,
  SCORING_VERSION,
  tierFor,
} from "./match.js";
import {
  ABROAD_ORDINARY_CAP,
  distanceKm,
  eventCard,
  eventHash,
  isFreshScore,
  logisticsCap,
  costAmount,
  logisticsScore,
  LOOSE_FIT_CAP,
  neutralPayoff,
  orderCards,
  PART_MAX,
  scoringPrompt,
  SCORING_SYSTEM,
  OFF_TOPIC_CAP,
  ONLINE_MODEST_PAYOFF_CAP,
  ONLINE_NO_PAYOFF_CAP,
  PART_TIME_ABROAD_CAP,
  scoringUrl,
  totalScore,
  validateScores,
  type RawScoreParts,
  type ScorePart,
} from "./prompt.js";
import {
  candidatesFor,
  CRON_CANDIDATES,
  DAILY_SCORE_CALLS,
  scoreAllUsers,
  scoreUser,
  shareByFormat,
  tasteFrom,
  TOP_CANDIDATES,
} from "./score-user.js";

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
  age: null as number | null,
  cityId: "athens",
  stage: null as Profile["stage"],
  opportunityTypes: [...OPPORTUNITY_TYPES] as Profile["opportunityTypes"],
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
  it("changes with the scoring version, so a new method re-scores everyone", () => {
    expect(SCORING_VERSION).toBeGreaterThanOrEqual(2);
    expect(profileHash(input)).toMatch(/^[0-9a-f]{16}$/);
  });

  it("ignores order and fields scoring doesn't read", () => {
    const hash = profileHash(input);
    expect(
      profileHash({ ...input, interests: ["robotics", "ai"], formats: ["online", "local"] }),
    ).toBe(hash);
    expect(profileHash({ ...input, goals: "Ship a startup" })).not.toBe(hash);
    expect(profileHash({ ...input, cityId: null })).not.toBe(hash);
    expect(profileHash({ ...input, age: 18 })).not.toBe(hash);
    expect(profileHash({ ...input, stage: "undergrad" })).not.toBe(hash);
    expect(profileHash({ ...input, opportunityTypes: ["hackathon", "scholarship"] })).not.toBe(
      hash,
    );
  });
});

describe("parseEligibility and free pre-filtering", () => {
  it("parses age ranges, bounds, and exclusive student stages conservatively", () => {
    expect(parseEligibility("Aged 15 to 25, based anywhere in Europe")).toEqual({
      minAge: 15,
      maxAge: 25,
      audience: [],
    });
    expect(parseEligibility("High school students only, ages 14-18")).toEqual({
      minAge: 14,
      maxAge: 18,
      audience: ["high_school"],
    });
    expect(parseEligibility("Undergraduates 18+ only")).toEqual({
      minAge: 18,
      maxAge: null,
      audience: ["undergrad"],
    });
    expect(parseEligibility("Open to students and professionals, under 26")).toEqual({
      minAge: null,
      maxAge: 25,
      audience: [],
    });
    // Non-age numbers ("spots", "ECTS credits", "countries") must never be parsed as ages.
    expect(parseEligibility("Up to 20 spots per university")).toEqual({
      minAge: null,
      maxAge: null,
      audience: [],
    });
    expect(parseEligibility("At least 30 ECTS credits, 30+ countries")).toEqual({
      minAge: null,
      maxAge: null,
      audience: [],
    });
    // Generic "students" alongside "recent graduates" must not hide from undergrad/grad students.
    expect(parseEligibility("Open to students and recent graduates")).toEqual({
      minAge: null,
      maxAge: null,
      audience: [],
    });
    // Greek stage stems (with accents/inflections), Ph.D., and young professionals match cleanly.
    expect(parseEligibility("Μαθητές λυκείου").audience).toEqual(["high_school"]);
    expect(parseEligibility("Για προπτυχιακούς φοιτητές").audience).toEqual(["undergrad"]);
    expect(parseEligibility("Ph.D. students only").audience).toEqual(["grad"]);
    expect(parseEligibility("Young professionals only").audience).toEqual(["early_career"]);
    // Opportunity titles map to the new opportunity types.
    expect(guessType("Onassis Tech Scholarship 2027")).toBe("scholarship");
    expect(guessType("CERN Summer Internship 2027")).toBe("internship");
    expect(guessType("Erasmus+ Youth Exchange Athens")).toBe("erasmus");
  });

  it("hides undated archive events whose title names only a past year, while keeping dated future ones", () => {
    const staleArchive = event({
      id: 99,
      title: "Tech and the City AUEB 2022",
      startsAt: null,
      endsAt: null,
      applyDeadline: null,
    });
    expect(isCandidate(staleArchive, profile, "local", undefined, now)).toBe(false);
    const futureDated = event({
      id: 100,
      title: "Annual Series 2025 Recap & 2027 Kickoff",
      startsAt: null,
      endsAt: null,
      applyDeadline: null,
    });
    expect(isCandidate(futureDated, profile, "local", undefined, now)).toBe(true);
  });

  it("reads age and stage from the eligibility text, not from what an older parser stored", () => {
    const college = event({
      id: 11,
      eligibility: "College students only; above legal age of majority in country of residence",
      minAge: null,
      maxAge: null,
      audience: ["undergrad"],
    });
    const person = (age: number, stage: Profile["stage"]) =>
      isCandidate(college, { ...profile, age, stage }, "online", undefined, now);
    expect(person(23, "grad")).toBe(true);
    expect(person(19, "undergrad")).toBe(true);
    expect(person(16, "undergrad")).toBe(false);
    expect(person(23, "early_career")).toBe(false);
  });

  it("filters out unchecked opportunity types, age mismatches, and stage mismatches for free", () => {
    const scholarship = event({
      id: 10,
      type: "scholarship",
      eligibility: "Master's and PhD students, aged 21 to 30",
      minAge: 21,
      maxAge: 30,
      audience: ["grad"],
    });
    const youngUndergrad = {
      ...profile,
      age: 19,
      stage: "undergrad" as const,
      opportunityTypes: ["hackathon", "fellowship", "scholarship"] as Profile["opportunityTypes"],
    };
    expect(isCandidate(scholarship, youngUndergrad, "local", undefined, now)).toBe(false);
    const matchingGrad = { ...youngUndergrad, age: 24, stage: "grad" as const };
    expect(isCandidate(scholarship, matchingGrad, "local", undefined, now)).toBe(true);
    const noScholarships = {
      ...matchingGrad,
      opportunityTypes: ["hackathon"] as Profile["opportunityTypes"],
    };
    expect(isCandidate(scholarship, noScholarships, "local", undefined, now)).toBe(false);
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

  it("tiers Greek cities and the Greece-wide home as the issue acceptance examples require", () => {
    const thessaloniki = event({ locationText: "Thessaloniki, Greece" });
    const athens = event({ locationText: "Athens, Greece" });
    const berlin = event({ locationText: "Berlin, Germany" });
    expect(tierFor(thessaloniki, "thessaloniki")).toBe("local");
    expect(tierFor(athens, "thessaloniki")).toBe("country");
    expect(tierFor(berlin, "thessaloniki")).toBe("abroad");

    expect(tierFor(thessaloniki, "greece")).toBe("country");
    expect(tierFor(athens, "greece")).toBe("country");
    expect(tierFor(berlin, "greece")).toBe("abroad");
    expect(tierFor(event({ locationText: "Venue", scoutedCityId: "athens" }), "greece")).toBe(
      "country",
    );
    // Scouting-city evidence fills a hidden address, but never overrides an explicit foreign place.
    expect(
      tierFor(
        event({
          locationText: "Berlin, Germany",
          city: "Berlin",
          country: "Germany",
          scoutedCityId: "athens",
        }),
        "athens",
      ),
    ).toBe("abroad");
  });

  it("keeps home-city scouted events local unless extraction names another country or city", () => {
    const scouted = { scoutedCityId: "athens" };
    // A suburb the aliases don't list is still the scouting city.
    expect(
      tierFor(
        event({
          ...scouted,
          locationText: "Zografou, Greece",
          city: "Zografou",
          country: "Greece",
        }),
        "athens",
      ),
    ).toBe("local");
    expect(
      tierFor(
        event({ ...scouted, locationText: "Μαρούσι", city: "Μαρούσι", country: "Ελλάδα" }),
        "athens",
      ),
    ).toBe("local");
    // Another curated city or another country is not.
    expect(
      tierFor(
        event({
          ...scouted,
          locationText: "Thessaloniki, Greece",
          city: "Thessaloniki",
          country: "Greece",
        }),
        "athens",
      ),
    ).toBe("country");
    expect(
      tierFor(
        event({ ...scouted, locationText: "Athens, GA", city: "Athens", country: "United States" }),
        "athens",
      ),
    ).toBe("abroad");
    // A foreign city with no country is not pulled into the scouting city.
    expect(
      tierFor(
        event({ ...scouted, locationText: "Berlin", city: "Berlin", country: null }),
        "athens",
      ),
    ).not.toBe("local");
    expect(
      tierFor(event({ ...scouted, locationText: "Venue", city: null, country: null }), "athens"),
    ).toBe("local");
    // Another curated city's source naming its own city with no country is in Greece (Larissa
    // answer-key page: extraction left the country out), unless the text names another country.
    const larissa = { scoutedCityId: "larissa", locationText: "" };
    expect(tierFor(event({ ...larissa, city: "Larissa", country: null }), "athens")).toBe(
      "country",
    );
    expect(tierFor(event({ ...larissa, city: "Λάρισα", country: "" }), "athens")).toBe("country");
    expect(
      tierFor(
        event({ ...larissa, locationText: "Larissa, Georgia", city: "Larissa", country: null }),
        "athens",
      ),
    ).toBe("abroad");
    expect(
      tierFor(event({ ...larissa, city: "Larissa", country: "United States" }), "athens"),
    ).toBe("abroad");
    expect(tierFor(event({ ...larissa, city: "Berlin", country: null }), "athens")).toBe("abroad");
    expect(
      tierFor(
        event({ ...larissa, locationText: "JOIST Innovation Space, Larissa", city: "Larissa" }),
        "athens",
      ),
    ).toBe("country");
    // A country code from extraction is read as the country (Larissa answer-key page: "GR").
    expect(tierFor(event({ ...larissa, city: "Larissa", country: "GR" }), "athens")).toBe(
      "country",
    );
    expect(tierFor(event({ ...larissa, city: "Larissa", country: "gr" }), "athens")).toBe(
      "country",
    );
    expect(
      tierFor(
        event({ scoutedCityId: "athens", locationText: "Athens", city: "Athens", country: "US" }),
        "athens",
      ),
    ).toBe("abroad");
    // A US Athens from Athens scouting stays abroad for other Greek homes.
    const athensGa = {
      scoutedCityId: "athens",
      locationText: "Classic Center, Athens, GA",
      city: "Athens",
      country: null,
    };
    expect(tierFor(event(athensGa), "thessaloniki")).toBe("abroad");
    expect(tierFor(event({ ...athensGa, locationText: "Athens, Ohio" }), "thessaloniki")).toBe(
      "abroad",
    );
    // An Athens district that shares a Thessaloniki name isn't local for Thessaloniki.
    expect(tierFor(event({ locationText: "Neapoli, Athens, Greece" }), "thessaloniki")).toBe(
      "country",
    );
  });
});

describe("feed formats for a country-level home", () => {
  it("treats Nearby as in-country and Travel as abroad for Elsewhere in Greece", () => {
    expect(matchesFormat("country", "local", true)).toBe(true);
    expect(matchesFormat("abroad", "local", true)).toBe(false);
    expect(matchesFormat("abroad", "travel", true)).toBe(true);
    expect(matchesFormat("country", "travel", true)).toBe(false);
    // City homes keep the old meaning.
    expect(matchesFormat("local", "local")).toBe(true);
    expect(matchesFormat("country", "travel")).toBe(true);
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
    // No stored payoff yet: an ordinary event counts as modest payoff (+1).
    expect(heuristicScore(event({ tags: [], title: "Mixer" }), profile, "abroad", now)).toBe(2);
  });

  it("keeps ranking past the displayed cap, so a local event isn't lost among online ones", () => {
    // Both reach the displayed 7; the online one starts sooner. Before the fix the tie went to
    // the earlier date, and adding Online pushed nearby 8s out of the first scoring batch.
    const local = event({
      id: 1,
      tags: ["ai", "robotics"],
      payoff: 3,
      startsAt: "2026-12-20T08:00:00.000Z",
      endsAt: null,
    });
    const online = event({
      id: 2,
      tags: ["ai", "robotics"],
      payoff: 3,
      isOnline: true,
      city: null,
      country: null,
      locationText: "Online",
      startsAt: "2026-12-12T08:00:00.000Z",
      endsAt: null,
    });
    const [first, second] = candidatesFor(profile, [online, local], new Map(), now);
    expect([first?.heuristic, second?.heuristic]).toEqual([7, 7]);
    expect(first?.event.id).toBe(1);
  });

  it("ranks high-payoff opportunities above ordinary events in the same place", () => {
    const traveller = { ...profile, formats: ["local", "travel"] };
    const later = { startsAt: "2027-03-01T08:00:00.000Z", endsAt: null };
    const score = (type: PublicEvent["type"], tags: string[], payoff: number): number =>
      heuristicScore(
        event({ ...later, tags, title: "Programme", type, payoff }),
        traveller,
        "abroad",
        now,
      );
    const offTopicHackathon = score("hackathon", [], 1);
    for (const type of [
      "internship",
      "fellowship",
      "scholarship",
      "summer_school",
      "erasmus",
    ] as const) {
      expect(score(type, [], 3)).toBe(offTopicHackathon + 3);
    }
    // A high-payoff internship that mentions none of their interests still beats an on-topic
    // ordinary hackathon abroad, so it reaches the AI-scored top candidates on a visit.
    expect(score("internship", [], 3)).toBeGreaterThan(score("hackathon", ["ai"], 1));
    // Still a pre-ranker capped at 7, never an 8+ match.
    expect(score("internship", ["ai", "robotics"], 3)).toBe(7);
  });
});

/** Four parts (fit 0–3, payoff 0–3, hands_on 0–2, logistics 0–2) + eligible:true summing to `score`. */
function parts(score: number): RawScoreParts {
  const order: ScorePart[] = ["fit", "payoff", "hands_on", "logistics"];
  const out: RawScoreParts = { eligible: true, fit: 0, payoff: 0, hands_on: 0, logistics: 0 };
  let left = score;
  for (const part of order) {
    out[part] = Math.min(PART_MAX[part], left);
    left -= out[part];
  }
  return out;
}

describe("eventCard and scoringPrompt", () => {
  it("adds days left, distance, the new facts and only the unverified fields that matter", () => {
    const card = eventCard(
      event({
        isOnline: false,
        scoutedCityId: null,
        locationText: "Berlin, Germany",
        city: "Berlin",
        country: "Germany",
        startsAt: "2026-12-15T10:00:00.000Z",
        applyDeadline: "2026-12-08T21:59:59.000Z",
        participation: "team",
        skillLevel: "advanced",
        selectivity: "40 teams selected",
        expectedSize: 160,
        perks: "Investor demo day",
        unverifiedFields: ["time", "prizes", "perks"],
      }),
      "abroad",
      now,
      "athens",
    );
    expect(card).toMatchObject({
      starts_in_days: 10,
      deadline_in_days: 3,
      participation: "team",
      skill_level: "advanced",
      selectivity: "40 teams selected",
      expected_size: 160,
      perks: "Investor demo day",
      unverified: ["prizes", "perks"],
    });
    // Curated home city distance is 0 when event is in Athens, null for non-curated cities or online.
    expect(card.distance_km).toBeNull();
    expect(
      eventCard(
        event({ locationText: "Athens, Greece", city: "Athens", country: "Greece" }),
        "local",
        now,
        "athens",
      ).distance_km,
    ).toBe(0);
    expect(eventCard(event({ isOnline: true }), "online", now, "athens").distance_km).toBeNull();
    expect(distanceKm({ latitude: 0, longitude: 0 }, { latitude: 0, longitude: 1 })).toBe(111);
    // 23 hours away is tomorrow, not today; an event already running is 0.
    expect(
      eventCard(event({ startsAt: "2026-12-06T09:00:00.000Z" }), "local", now).starts_in_days,
    ).toBe(1);
    expect(
      eventCard(event({ startsAt: "2026-12-04T09:00:00.000Z" }), "local", now).starts_in_days,
    ).toBe(0);
    // Registration deadlines count calendar days in the event's zone: today 0, tomorrow 1.
    expect(
      eventCard(event({ applyDeadline: "2026-12-05T21:59:59.000Z" }), "local", now)
        .deadline_in_days,
    ).toBe(0);
    expect(
      eventCard(event({ applyDeadline: "2026-12-06T21:59:59.000Z" }), "local", now)
        .deadline_in_days,
    ).toBe(1);
  });

  it("orders cards by date then id and passes the person's taste", () => {
    const late = eventCard(event({ id: 2, startsAt: "2027-02-01T08:00:00.000Z" }), "local", now);
    const early = eventCard(event({ id: 3, startsAt: "2027-01-01T08:00:00.000Z" }), "local", now);
    const undated = eventCard(event({ id: 1, startsAt: null, endsAt: null }), "local", now);
    expect(orderCards([late, undated, early]).map((card) => card.id)).toEqual([3, 2, 1]);
    const prompt = scoringPrompt(profile, [late, early], {
      liked: [{ title: "Robo Cup", type: "competition", tags: ["robotics"] }],
      passedOn: [{ title: "Crypto Night", type: "meetup", tags: ["web3"] }],
    });
    const person = JSON.parse(prompt.split("\n")[1] ?? "") as Record<string, unknown>;
    expect(person.liked).toEqual([{ title: "Robo Cup", type: "competition", tags: ["robotics"] }]);
    expect(person.passed_on).toEqual([{ title: "Crypto Night", type: "meetup", tags: ["web3"] }]);
    expect(prompt.indexOf('"id":3')).toBeLessThan(prompt.indexOf('"id":2'));
  });

  it("labels a traveller the way the logistics rule names them", () => {
    const card = eventCard(event({ id: 1 }), "abroad", now);
    const prompt = scoringPrompt({ ...profile, formats: ["local", "travel"] }, [card]);
    const person = JSON.parse(prompt.split("\n")[1] ?? "") as { formats: string[] };
    // The rule softens distance only for someone "willing to travel": the label must match it.
    expect(person.formats).toContain("willing to travel");
    expect(SCORING_SYSTEM).toContain("Logistics are not yours to score");
    expect(SCORING_SYSTEM).toContain("Selectivity is NOT a penalty");
  });

  it("builds taste from saved, going, dismissed and hidden events, at most 6 of each", () => {
    const events = Array.from({ length: 10 }, (_, index) =>
      event({ id: index + 1, title: `E${String(index + 1)}` }),
    );
    const statuses = new Map<number, "saved" | "going" | "dismissed" | "hidden">([
      [1, "saved"],
      [2, "going"],
      [3, "dismissed"],
      [10, "hidden"],
      [42, "saved"],
      ...[4, 5, 6, 7, 8, 9].map((id) => [id, "saved"] as [number, "saved"]),
    ]);
    const taste = tasteFrom(events, statuses);
    expect(taste.liked).toHaveLength(6);
    expect(taste.liked.slice(0, 2).map((item) => item.title)).toEqual(["E1", "E2"]);
    expect(taste.passedOn.map((item) => item.title)).toEqual(["E3", "E10"]);
  });
});

describe("validateScores", () => {
  it("drops unknown ids, invalid fit and empty reasons, computes the parts and cuts long reasons", () => {
    const text = JSON.stringify({
      scores: [
        { event_id: 1, ...parts(9), reason: " Great fit " },
        { event_id: 2, ...parts(6), fit: 1.5, reason: "fractional part" },
        { event_id: 3, ...parts(6), payoff: 4, reason: "legacy part ignored" },
        { event_id: 4, ...parts(5), reason: "  " },
        { event_id: 99, ...parts(5), reason: "not asked" },
        { event_id: 1, ...parts(2), reason: "duplicate" },
        { event_id: 5, ...parts(4), reason: "x".repeat(200) },
        { event_id: 6, score: 7, reason: "old format, no parts" },
      ],
    });
    const valid = validateScores(text, new Set([1, 2, 3, 4, 5, 6]));
    expect([...valid.keys()]).toEqual([1, 3, 5]);
    // No card context: unknown payoff and hands-on are neutral (1 each), never the minimum.
    expect(valid.get(1)).toEqual({
      score: 7,
      reason: "Great fit",
      parts: { fit: 3, payoff: 1, handsOn: 1, logistics: 2, eligible: true },
    });
    expect(valid.get(5)?.reason).toHaveLength(140);
    expect(validateScores("not json", new Set([1])).size).toBe(0);
    expect(validateScores(null, new Set([1])).size).toBe(0);
  });

  it("forces 0 for ineligible, caps off-topic at 2, and caps ordinary abroad events without travel funding at 5", () => {
    expect(totalScore({ eligible: true, fit: 0, payoff: 3, hands_on: 2, logistics: 2 })).toBe(
      OFF_TOPIC_CAP,
    );
    expect(totalScore({ eligible: false, fit: 3, payoff: 3, hands_on: 2, logistics: 2 })).toBe(0);
    expect(totalScore({ eligible: true, fit: 3, payoff: 3, hands_on: 2, logistics: 2 })).toBe(10);
    // Loosely related (fit 1): a free online hackathon with prizes stays at 5, not 7.
    expect(totalScore({ eligible: true, fit: 1, payoff: 2, hands_on: 2, logistics: 2 })).toBe(
      LOOSE_FIT_CAP,
    );
    expect(totalScore({ eligible: true, fit: 1, payoff: 1, hands_on: 1, logistics: 1 })).toBe(4);
    // A solid match (fit 2) is not capped.
    expect(totalScore({ eligible: true, fit: 2, payoff: 2, hands_on: 2, logistics: 2 })).toBe(8);

    // Ordinary abroad hackathon (payoff 1, no travel funding): logistics forced to 0 and total capped at 5.
    const ordinaryAbroad = validateScores(
      JSON.stringify({
        scores: [
          {
            event_id: 1,
            eligible: true,
            fit: 3,
            payoff: 1,
            hands_on: 2,
            logistics: 1,
            reason: "Weekend US hackathon",
          },
        ],
      }),
      new Set([1]),
      new Map([[1, { tier: "abroad", travel_support: null, payoff: 1, hands_on: 2 }]]),
    );
    expect(ordinaryAbroad.get(1)).toEqual({
      score: ABROAD_ORDINARY_CAP,
      reason: "Weekend US hackathon",
      parts: { fit: 3, payoff: 1, handsOn: 2, logistics: 0, eligible: true },
    });

    // "No travel reimbursement" is not funding: still the ordinary-abroad cap and 0 logistics.
    const unfunded = validateScores(
      JSON.stringify({
        scores: [{ event_id: 4, eligible: true, fit: 3, reason: "Canadian student hackathon" }],
      }),
      new Set([4]),
      new Map([
        [4, { tier: "abroad", travel_support: "No travel reimbursement", payoff: 1, hands_on: 2 }],
      ]),
    );
    expect(unfunded.get(4)?.score).toBe(ABROAD_ORDINARY_CAP);
    expect(unfunded.get(4)?.parts.logistics).toBe(0);

    // Prestigious funded SF programme (Philoxenia): full 10/10!
    const philoxenia = validateScores(
      JSON.stringify({
        scores: [
          {
            event_id: 2,
            eligible: true,
            fit: 3,
            payoff: 3,
            hands_on: 2,
            logistics: 2,
            reason: "Two-week SF residency with YC founders and paid stay",
          },
        ],
      }),
      new Set([2]),
      new Map([
        [2, { tier: "abroad", travel_support: "Accommodation covered", payoff: 3, hands_on: 2 }],
      ]),
    );
    expect(philoxenia.get(2)?.score).toBe(10);

    // Users with no curated home city ("Other / anywhere") aren't penalized by the abroad cap.
    const anywhereUser = validateScores(
      JSON.stringify({
        scores: [
          {
            event_id: 3,
            eligible: true,
            fit: 3,
            payoff: 1,
            hands_on: 2,
            logistics: 1,
            reason: "Weekend hackathon",
          },
        ],
      }),
      new Set([3]),
      new Map([
        [3, { tier: "abroad", travel_support: null, hasHomeCity: false, payoff: 1, hands_on: 2 }],
      ]),
    );
    expect(anywhereUser.get(3)).toEqual({
      score: 7,
      reason: "Weekend hackathon",
      parts: { fit: 3, payoff: 1, handsOn: 2, logistics: 1, eligible: true },
    });
  });
  it("keeps payoff and hands-on identical across users while logistics stay personal", () => {
    const response = JSON.stringify({
      scores: [
        {
          event_id: 1,
          eligible: true,
          fit: 2,
          // Even if a model emits these legacy/extra fields, extraction owns them now.
          payoff: 0,
          hands_on: 0,
          logistics: 0,
          reason: "Useful robotics practice",
        },
      ],
    });
    const asked = new Set([1]);
    const shared = { travel_support: null, payoff: 2, hands_on: 1, willingToTravel: true };
    const local = validateScores(
      response,
      asked,
      new Map([[1, { ...shared, tier: "local" as const }]]),
    );
    const abroad = validateScores(
      response,
      asked,
      new Map([[1, { ...shared, tier: "abroad" as const }]]),
    );
    expect(local.get(1)?.parts).toMatchObject({ payoff: 2, handsOn: 1, logistics: 2 });
    expect(abroad.get(1)?.parts).toMatchObject({ payoff: 2, handsOn: 1, logistics: 1 });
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
    text: JSON.stringify({
      scores: entries.map(({ score, ...rest }) => ({ ...rest, ...parts(score) })),
    }),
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
  it("scores the top 50 in 3 batches of 20 at medium effort and is a no-op once fresh", async () => {
    const store = await storeWith(60);
    const llm = new FakeLlm((ids) =>
      answer(ids.map((id) => ({ event_id: id, score: id % 11, reason: `reason ${String(id)}` }))),
    );
    const result = await scoreUser(deps(store, llm), "u1");
    expect(result).toMatchObject({ status: "scored", llmScored: 50, heuristic: 0 });
    expect(llm.requests).toHaveLength(3);
    expect(llm.requests.map((request) => request.prompt.split("\n").length - 4)).toEqual([
      20, 20, 10,
    ]);
    expect(llm.requests.every((request) => request.effort === "medium")).toBe(true);
    expect(store.llmCalls.filter((call) => call.purpose === "score")).toHaveLength(3);
    // Idempotent per (user, profile hash): the top 50 are fresh, so a repeat call is a no-op.
    expect((await scoreUser(deps(store, llm), "u1")).status).toBe("fresh");
    expect(llm.requests).toHaveLength(3);
    // The cron looks deeper and scores the remaining 10.
    expect(await scoreUser(deps(store, llm), "u1", 100)).toMatchObject({ llmScored: 10 });
    expect(llm.requests).toHaveLength(4);
  });

  it("keeps cron scoring calls out of the user's daily interactive cap", async () => {
    const store = await storeWith(3);
    const runId = await store.startRun(now);
    for (let index = 0; index < DAILY_SCORE_CALLS; index++) {
      await store.recordLlmCall({
        runId,
        userId: "u1",
        purpose: "score",
        url: "cron",
        model: "claude-haiku-5-5",
        outcome: "ok",
        inputTokens: 0,
        outputTokens: 0,
        costUsd: 0,
        at: now,
      });
    }
    const llm = new FakeLlm((ids) =>
      answer(ids.map((id) => ({ event_id: id, score: 8, reason: "fits" }))),
    );
    const result = await scoreUser(deps(store, llm), "u1");
    expect(result).toMatchObject({ status: "scored", llmScored: 3, heuristic: 0 });
    expect(llm.requests).toHaveLength(1);
  });

  it("preserves cached scores when editing a profile and changing it back", async () => {
    const store = await storeWith(3);
    const llm = new FakeLlm((ids) =>
      answer(ids.map((id) => ({ event_id: id, score: 8, reason: "fits" }))),
    );
    await scoreUser(deps(store, llm), "u1");
    expect(llm.requests).toHaveLength(1);

    // Edit goals -> new profile hash scores cleanly.
    const edited = { ...input, goals: "Explore cloud security" };
    await store.forUser("u1").saveProfile(edited, profileHash(edited), now);
    await scoreUser(deps(store, llm), "u1");
    expect(llm.requests).toHaveLength(2);

    // Revert to original goals -> instant cache hit, 0 LLM calls.
    await store.forUser("u1").saveProfile(input, profileHash(input), now);
    const reverted = await scoreUser(deps(store, llm), "u1");
    expect(reverted.status).toBe("fresh");
    expect(llm.requests).toHaveLength(2);
  });

  it("prioritizes user-added link events ahead of the heuristic cut", async () => {
    const store = await storeWith(55);
    const linkId = await store.insertIfNew(
      {
        source: "link",
        sourceId: "https://example.test/philoxenia",
        canonicalUrl: "https://example.test/philoxenia",
        dedupeHash: null,
        title: "Philoxenia SF",
        organiser: "Hustle Hours",
        type: "other",
        startsAt: null,
        endsAt: null,
        timezone: "UTC",
        locationText: "San Francisco",
        isOnline: false,
        scoutedCityId: null,
        accessType: null,
        registerUrl: null,
        prizes: null,
        tags: [],
        unverifiedFields: [],
      },
      now,
      { origin: "link", addedBy: "u1" },
    );
    if (linkId === null) throw new Error("link insert failed");
    const linkEvent = await store.getEvent(linkId);
    if (linkEvent === null) throw new Error("link missing");
    await store.applyExtraction(linkId, { ...linkEvent, ...NO_DETAILS }, "ready", now);
    await store.addUserLink("u1", linkId);

    const scoredIds: number[] = [];
    const llm = new FakeLlm((ids) => {
      scoredIds.push(...ids);
      return answer(ids.map((id) => ({ event_id: id, score: 8, reason: "fits" })));
    });
    await scoreUser(deps(store, llm), "u1");
    expect(scoredIds).toContain(linkId);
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
      parts: { fit: 3, payoff: 2, handsOn: 2, logistics: 2, eligible: true },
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

  it("gives each call what's left of a time budget and skips the retry pass when it's short", async () => {
    const store = await storeWith(4);
    const llm = new FakeLlm((ids) =>
      answer(ids.filter((id) => id <= 2).map((id) => ({ event_id: id, score: 8, reason: "fits" }))),
    );
    const result = await scoreUser(deps(store, llm), "u1", 50, { timeBudgetMs: 5_000 });
    expect(result).toMatchObject({ llmScored: 2, heuristic: 2 });
    expect(llm.requests).toHaveLength(1);
    expect(llm.requests[0]?.deadlineMs).toBeLessThanOrEqual(5_000);
    expect(llm.requests[0]?.deadlineMs).toBeGreaterThan(0);
  });

  it("logs a timed-out call at its worst-case cost, so the monthly cap never undercounts", async () => {
    const store = await storeWith(2);
    const slow = new FakeLlm(
      () => new LlmError("anthropic: call timed out", "systemic", { timedOut: true }),
    );
    expect(await scoreUser(deps(store, slow), "u1")).toMatchObject({ llmScored: 0, heuristic: 2 });
    const [call] = store.llmCalls;
    expect(call).toMatchObject({ outcome: "timeout", purpose: "score" });
    expect(call?.costUsd).toBeGreaterThan(0);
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
    expect(result.capped).toBe(true);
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
    const u2Hash = profileHash({ ...input, interests: ["web"] });
    expect((await store.scoresFor("u2")).map((score) => score.profileHash)).toEqual([
      u2Hash,
      u2Hash,
      u2Hash,
    ]);
  });

  it("stops starting new users once the cron's time budget is used", async () => {
    const store = await storeWith(1);
    const llm = new FakeLlm((ids) =>
      answer(ids.map((id) => ({ event_id: id, score: 7, reason: "fits" }))),
    );
    const result = await scoreAllUsers(deps(store, llm), 0);
    expect(result.users).toBe(0);
    expect(result.notes[0]).toMatch(/time budget reached/);
    expect(llm.requests).toHaveLength(0);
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
    event({ id: 1, title: "AI night", tags: ["ai"], eligibility: "Ages 13-17" }),
    event({ id: 2, tags: ["robotics", "ai"] }),
    event({ id: 3, tags: [], title: "Design night" }),
  ];
  const query: FeedQuery = { view: "all", min: 0, types: [], format: null };

  it("counts as checked tonight only the unscored events the nightly run reaches", () => {
    const many = Array.from({ length: CRON_CANDIDATES + 30 }, (_, index) =>
      event({ id: index + 1, title: `AI night ${String(index + 1)}`, tags: ["ai"] }),
    );
    // The top 50 in pre-rank order were scored at the profile change.
    const top = candidatesFor(profile, many, new Map(), now).slice(0, TOP_CANDIDATES);
    const scored = top.map(({ event: item }) => ({
      eventId: item.id,
      score: 7,
      reason: "r",
      model: "haiku" as const,
      profileHash: profile.profileHash,
      scoredAt: now.toISOString(),
    }));
    const feed = buildFeed(profile, many, new Map(), scored, now, query);
    expect(feed.scoringState).toBe("ready");
    expect(feed.unscoredCount).toBe(CRON_CANDIDATES + 30 - TOP_CANDIDATES);
    expect(feed.tonightCount).toBe(CRON_CANDIDATES - TOP_CANDIDATES);
  });

  it("hides unscored events in For you, shows LLM-scored ones best-first, and excludes ineligible scout events", () => {
    const quick = buildFeed(profile, events, new Map(), [], now, query);
    expect(quick.items).toEqual([]);
    expect(quick.unscoredCount).toBe(3);
    expect(quick.tonightCount).toBe(3);
    expect(quick.scoringPending).toBe(true);
    expect(quick.scoringState).toBe("pending");
    // The poster bills the candidates being checked, best guess first.
    expect(quick.preview.map((title) => title.id).sort()).toEqual([1, 2, 3]);
    expect(quick.preview.find((title) => title.id === 3)?.title).toBe("Design night");

    const scored = [1, 2, 3].map((eventId) => ({
      eventId,
      score: eventId === 3 ? 9 : eventId === 1 ? 0 : 4,
      reason: "r",
      parts: {
        fit: eventId === 3 ? 3 : 1,
        payoff: eventId === 3 ? 2 : 1,
        handsOn: 2,
        logistics: 2,
        eligible: eventId !== 1,
      },
      model: "haiku" as const,
      profileHash: profile.profileHash,
      scoredAt: now.toISOString(),
    }));
    const feed = buildFeed(profile, events, new Map(), scored, now, query);
    // Event 1 is ineligible (eligible: false), so it stays out of For you; 3 (9) leads 2 (4).
    expect(feed.items.map((item) => item.event.id)).toEqual([3, 2]);
    expect(feed.scoringPending).toBe(false);
    expect(feed.unscoredCount).toBe(0);
    expect(feed.tonightCount).toBe(0);
    expect(feed.preview).toEqual([]);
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
    const scored = [1, 2, 3].map((eventId) => ({
      eventId,
      score: eventId === 2 ? 8 : 5,
      reason: "r",
      parts: { fit: 2, payoff: 2, handsOn: 2, logistics: 2, eligible: true },
      model: "haiku" as const,
      profileHash: profile.profileHash,
      scoredAt: now.toISOString(),
    }));
    const ids = (q: Partial<FeedQuery>) =>
      buildFeed(profile, events, statuses, scored, now, { ...query, ...q }).items.map(
        (item) => item.event.id,
      );
    expect(ids({})).toEqual([2, 1]);
    expect(ids({ view: "saved" })).toEqual([1]);
    expect(ids({ view: "dismissed" })).toEqual([3]);
    expect(ids({ min: 6 })).toEqual([2]);
    expect(ids({ types: ["meetup"] })).toEqual([]);
    // Several types keep any of them.
    expect(ids({ types: ["meetup", ...new Set(events.map((event) => event.type))] })).toEqual([
      2, 1,
    ]);
    expect(ids({ format: "online" })).toEqual([]);
    expect(ids({ format: "local" })).toEqual([2, 1]);
  });
});

describe("stale scores when an event's facts change", () => {
  it("hashes the facts the scorer reads, not the clock", () => {
    const base = event();
    expect(eventHash(base)).toBe(eventHash({ ...base }));
    expect(eventHash(base)).not.toBe(eventHash({ ...base, travelSupport: "Flights covered" }));
    expect(eventHash(base)).not.toBe(eventHash({ ...base, payoff: 3 }));
    expect(eventHash(base)).not.toBe(eventHash({ ...base, handsOn: 2 }));
    expect(eventHash(base)).not.toBe(eventHash({ ...base, startsAt: "2027-01-11T08:00:00.000Z" }));
    // Fields the card doesn't carry don't make a score stale.
    expect(eventHash(base)).toBe(eventHash({ ...base, registerUrl: "https://example.test/apply" }));
  });

  it("counts a score fresh only for this profile and the event's current facts", () => {
    const base = event();
    const score = {
      eventId: 1,
      score: 8,
      reason: "r",
      model: "haiku" as const,
      profileHash: profile.profileHash,
      eventHash: eventHash(base),
      scoredAt: now.toISOString(),
    };
    expect(isFreshScore(score, profile.profileHash, base)).toBe(true);
    expect(isFreshScore(score, "other", base)).toBe(false);
    expect(isFreshScore(score, profile.profileHash, { ...base, prizes: "€5,000" })).toBe(false);
    expect(isFreshScore({ ...score, eventHash: null }, profile.profileHash, base)).toBe(false);
    expect(isFreshScore({ ...score, model: "heuristic" }, profile.profileHash, base)).toBe(false);
  });

  it("re-scores an event whose facts changed, and only that one", async () => {
    const store = await storeWith(3);
    const llm = new FakeLlm((ids) =>
      answer(ids.map((id) => ({ event_id: id, score: 6, reason: `reason ${String(id)}` }))),
    );
    await scoreUser(deps(store, llm), "u1");
    expect(llm.requests).toHaveLength(1);
    expect((await scoreUser(deps(store, llm), "u1")).status).toBe("fresh");

    // A re-extraction finds travel funding for event 2.
    await store.requeueForExtraction([2], now);
    const stored = await store.getEvent(2);
    if (stored === null) throw new Error("missing");
    await store.applyExtraction(2, { ...stored, travelSupport: "Flights covered" }, "ready", now);

    expect(await scoreUser(deps(store, llm), "u1")).toMatchObject({ llmScored: 1 });
    expect(llm.requests).toHaveLength(2);
    expect(llm.requests[1]?.url).toBe(`lineup:score/${profile.profileHash}/2`);
  });

  it("keeps showing a stale AI score until the new one lands, asking again after a wait", () => {
    const base = event();
    const scoredAt = (at: string) => [
      {
        eventId: 1,
        score: 8,
        reason: "r",
        parts: { fit: 3, payoff: 2, handsOn: 2, logistics: 1, eligible: true },
        model: "haiku" as const,
        profileHash: profile.profileHash,
        eventHash: "old-facts",
        scoredAt: at,
      },
    ];
    const query: FeedQuery = { view: "all", min: 0, types: [], format: null };
    const recent = buildFeed(profile, [base], new Map(), scoredAt(now.toISOString()), now, query);
    expect(recent.items.map((item) => [item.event.id, item.source])).toEqual([[1, "llm"]]);
    expect(recent.scoringPending).toBe(false);
    const old = buildFeed(
      profile,
      [base],
      new Map(),
      scoredAt("2026-12-05T09:00:00.000Z"),
      now,
      query,
    );
    expect(old.items).toHaveLength(1);
    expect(old.scoringPending).toBe(true);
  });

  it("keeps a stale AI score when the re-score fails, marking the attempt", async () => {
    const store = await storeWith(1);
    const before = {
      eventId: 1,
      score: 9,
      reason: "fits",
      parts: { fit: 3, payoff: 2, handsOn: 2, logistics: 2, eligible: true },
      model: "haiku" as const,
      profileHash: profile.profileHash,
      eventHash: "old-facts",
      scoredAt: "2026-12-01T00:00:00.000Z",
    };
    await store.saveScores("u1", [before]);
    await scoreUser(deps(store, new FakeLlm(() => new LlmError("down", "systemic"))), "u1");
    expect(await store.scoresFor("u1")).toEqual([{ ...before, scoredAt: now.toISOString() }]);
  });

  it("leaves a new AI score another run saved meanwhile untouched when this run fails", async () => {
    const store = await storeWith(1);
    const current = await store.getEvent(1);
    if (current === null) throw new Error("missing");
    const fresh = {
      eventId: 1,
      score: 9,
      reason: "fits",
      parts: { fit: 3, payoff: 2, handsOn: 2, logistics: 2, eligible: true },
      model: "haiku" as const,
      profileHash: profile.profileHash,
      eventHash: eventHash(current),
      scoredAt: "2026-12-01T00:00:00.000Z",
    };
    const failing = new FakeLlm(() => new LlmError("down", "systemic"));
    const racing = {
      ...deps(store, failing),
      llm: {
        complete: async (request: LlmRequest) => {
          await store.saveScores("u1", [fresh]);
          return failing.complete(request);
        },
      },
    };
    await scoreUser(racing, "u1");
    expect(await store.scoresFor("u1")).toEqual([fresh]);
  });
});

describe("rules enforced in code", () => {
  const entry = (overrides: Record<string, unknown> = {}) =>
    JSON.stringify({
      scores: [
        {
          event_id: 1,
          eligible: true,
          fit: 3,
          payoff: 3,
          hands_on: 2,
          logistics: 2,
          reason: "r",
          ...overrides,
        },
      ],
    });

  it("hides an ineligible event only when the event states its eligibility", () => {
    const ineligible = (eligibility: string | null) =>
      buildFeed(
        profile,
        [event({ eligibility })],
        new Map(),
        [
          {
            eventId: 1,
            score: 0,
            reason: "Not eligible: for women founders",
            parts: { fit: 3, payoff: 2, handsOn: 2, logistics: 2, eligible: false },
            model: "haiku" as const,
            profileHash: profile.profileHash,
            eventHash: eventHash(event({ eligibility })),
            scoredAt: now.toISOString(),
          },
        ],
        now,
        { view: "all", min: 0, types: [], format: null },
      ).items.map((item) => [item.event.id, item.score]);
    expect(ineligible("Ages 13-17")).toEqual([]);
    // Judged from the summary, or a model mistake: still visible, as a 0 with its reason.
    expect(ineligible(null)).toEqual([[1, 0]]);
  });

  it("caps logistics by distance and travel funding", () => {
    const cap = (
      tier: "local" | "online" | "country" | "abroad",
      funded: boolean,
      payoff: number,
      extra: { hasHomeCity?: boolean; willingToTravel?: boolean } = {},
    ) => logisticsCap({ tier, travel_support: funded ? "Flights" : null, ...extra }, payoff);
    expect(cap("local", false, 0)).toBe(2);
    expect(cap("online", false, 0)).toBe(2);
    expect(cap("country", true, 3)).toBe(1);
    expect(cap("abroad", true, 0)).toBe(2);
    expect(cap("abroad", false, 2)).toBe(1);
    expect(cap("abroad", false, 1)).toBe(0);
    expect(cap("abroad", false, 3, { willingToTravel: false })).toBe(0);
    expect(cap("abroad", true, 3, { willingToTravel: false })).toBe(1);
    expect(cap("abroad", false, 0, { hasHomeCity: false })).toBe(1);
    expect(cap("abroad", true, 0, { hasHomeCity: false })).toBe(2);
    expect(logisticsCap(undefined, 0)).toBe(PART_MAX.logistics);
  });

  it("caps part-time and working-student internships abroad at 5, not at home", () => {
    const parts: RawScoreParts = { eligible: true, fit: 3, payoff: 3, hands_on: 2, logistics: 2 };
    const role = (summary: string, extra: Record<string, unknown> = {}) => ({
      tier: "abroad" as const,
      type: "internship",
      travel_support: "Relocation support",
      title: "Software Engineer Intern",
      summary,
      ...extra,
    });
    const partTime = "Part-time internship in Würselen, about 20hrs per week.";
    expect(totalScore(parts, role(partTime))).toBe(PART_TIME_ABROAD_CAP);
    expect(totalScore(parts, role("Paid role.", { title: "Working Student Data Engineer" }))).toBe(
      PART_TIME_ABROAD_CAP,
    );
    expect(totalScore(parts, role("Student worker in Glostrup."))).toBe(PART_TIME_ABROAD_CAP);
    expect(totalScore(parts, role("Approximately 20 hours/week."))).toBe(PART_TIME_ABROAD_CAP);
    // Full-time abroad, the same role at home or in the same country, and non-internships keep their score.
    expect(totalScore(parts, role("12-week full-time summer internship, 40 hours per week."))).toBe(
      10,
    );
    expect(totalScore(parts, role(partTime, { tier: "local", travel_support: null }))).toBe(10);
    expect(totalScore(parts, role(partTime, { type: "conference" }))).toBe(10);
    // With no home city nothing is known to be far away.
    expect(totalScore(parts, role(partTime, { hasHomeCity: false }))).toBe(10);
  });

  it("caps online events by their rated payoff: 3 for payoff 0, 5 for payoff 1 (issue #45)", () => {
    const online = (payoff: number | null, fit = 2) =>
      totalScore(
        { eligible: true, fit, payoff: payoff ?? 1, hands_on: 2, logistics: 2 },
        { tier: "online", type: "hackathon", travel_support: null, payoff },
      );
    // HACKRISE'26 and Innovation AI: fit 2 + payoff 1 + hands-on 2 + logistics 2 was a 7.
    expect(online(1)).toBe(ONLINE_MODEST_PAYOFF_CAP);
    // Women in Data: a dead-on topic still needs something to win online.
    expect(online(1, 3)).toBe(ONLINE_MODEST_PAYOFF_CAP);
    expect(online(0)).toBe(ONLINE_NO_PAYOFF_CAP);
    expect(online(0, 0)).toBe(2);
    // Strong payoff online, an unknown (neutral) payoff, and the same event in person are untouched.
    expect(online(2)).toBe(8);
    expect(online(null, 3)).toBe(8);
    // Unrated, but its stated cash is modest (Women in Data, "€500"): capped like payoff 1.
    const unrated = (prizes: string | null, type = "hackathon") =>
      totalScore(
        { eligible: true, fit: 3, payoff: 1, hands_on: 2, logistics: 2 },
        { tier: "online", type, travel_support: null, payoff: null, prizes },
      );
    expect(unrated("€500")).toBe(ONLINE_MODEST_PAYOFF_CAP);
    expect(unrated("$30,000 total prizes")).toBe(8);
    expect(unrated("3 non-cash prizes")).toBe(8);
    expect(unrated("€500", "conference")).toBe(8);
    expect(
      totalScore(
        { eligible: true, fit: 3, payoff: 1, hands_on: 2, logistics: 2 },
        { tier: "local", type: "hackathon", travel_support: null, payoff: 1 },
      ),
    ).toBe(8);
  });

  it("lowers logistics for cost and an imminent deadline", () => {
    const context = {
      tier: "local" as const,
      travel_support: null,
      payoff: 1,
      hands_on: 1,
    };
    expect(logisticsScore(context, 1)).toBe(2);
    expect(logisticsScore({ ...context, deadline_in_days: 0 }, 1)).toBe(0);
    expect(logisticsScore({ ...context, deadline_in_days: 1 }, 1)).toBe(1);
    expect(logisticsScore({ ...context, deadline_in_days: 2 }, 1)).toBe(2);
    expect(logisticsScore({ ...context, cost: "Free" }, 1)).toBe(2);
    expect(logisticsScore({ ...context, cost: "€150" }, 1)).toBe(1);
    expect(logisticsScore({ ...context, cost: "€500" }, 1)).toBe(0);
    expect(logisticsScore({ ...context, cost: "€1,200 plus travel" }, 1)).toBe(0);
    expect(logisticsScore({ ...context, cost: "€10k" }, 1)).toBe(0);
    expect(logisticsScore({ ...context, cost: "Free until 2027" }, 1)).toBe(2);
    expect(logisticsScore({ ...context, cost: "€2,000" }, 1)).toBe(0);
  });

  it("reads only currency amounts the participant pays from cost text", () => {
    expect(costAmount("Free for the first 500 registrants")).toBeNull();
    expect(costAmount("Free, limited to 200 seats")).toBeNull();
    expect(costAmount("Free (a €1,500 value)")).toBeNull();
    expect(costAmount("Fully funded; tuition of €4,000 waived")).toBeNull();
    expect(costAmount("Participation fee €0; travel reimbursed up to €275")).toBe(0);
    expect(costAmount("₹500")).toBeNull();
    expect(costAmount("€1.200")).toBe(1200);
    expect(costAmount("150 euros")).toBe(150);
    expect(costAmount("EUR 300")).toBe(300);
    expect(costAmount("€12.50")).toBe(12.5);
    expect(costAmount("€ 600")).toBe(600);
    expect(costAmount("600 ευρώ")).toBe(600);
    expect(costAmount("Freelancers: €400")).toBe(400);
    expect(costAmount("Self-funded participants pay €450")).toBe(450);
  });

  it("scores a missing payoff or hands-on rating as neutral, not zero", () => {
    expect(neutralPayoff("internship")).toBe(2);
    expect(neutralPayoff("hackathon")).toBe(1);
    const response = JSON.stringify({
      scores: [{ event_id: 1, eligible: true, fit: 3, reason: "Dead-on" }],
    });
    const local = validateScores(
      response,
      new Set([1]),
      new Map([
        [
          1,
          {
            tier: "local" as const,
            travel_support: null,
            type: "fellowship",
            payoff: null,
            hands_on: null,
          },
        ],
      ]),
    );
    // 3 fit + 2 neutral programme payoff + 1 neutral hands-on + 2 logistics.
    expect(local.get(1)?.score).toBe(8);
  });

  it("stores and adds up the capped logistics, whatever the model said", () => {
    const sameCountry = validateScores(
      entry(),
      new Set([1]),
      new Map([[1, { tier: "country" as const, travel_support: null, payoff: 3, hands_on: 2 }]]),
    );
    expect(sameCountry.get(1)).toEqual({
      score: 9,
      reason: "r",
      parts: { fit: 3, payoff: 3, handsOn: 2, logistics: 1, eligible: true },
    });
    expect(
      totalScore(
        { eligible: true, fit: 3, payoff: 3, hands_on: 2, logistics: 2 },
        { tier: "abroad", travel_support: null, willingToTravel: true },
      ),
    ).toBe(9);
  });
});

describe("candidate order shares the scoring cut between formats", () => {
  const later = { startsAt: "2027-02-01T08:00:00.000Z", endsAt: null };
  // Strong online programmes: on-topic fellowships, top payoff (pre-rank well above any meetup).
  const onlineFellowships = (count: number, firstId = 1000) =>
    Array.from({ length: count }, (_, index) =>
      event({
        id: firstId + index,
        title: `Remote AI fellowship ${String(index + 1)}`,
        type: "fellowship",
        tags: ["ai", "robotics"],
        payoff: 3,
        isOnline: true,
        city: null,
        country: null,
        locationText: "Online",
        ...later,
      }),
    );
  // Ordinary nearby meetups: off-topic in tags, modest payoff, so they lose every pre-rank tie.
  const athensMeetups = (count: number, firstId = 1) =>
    Array.from({ length: count }, (_, index) =>
      event({
        id: firstId + index,
        title: `Athens builders night ${String(index + 1)}`,
        type: "meetup",
        tags: [],
        payoff: 1,
        city: "Athens",
        country: "Greece",
        // Later meetups start later, so the pre-rank order inside Nearby is known.
        startsAt: `2027-01-${String(10 + index).padStart(2, "0")}T18:00:00.000Z`,
        endsAt: null,
      }),
    );
  const berlinHacks = (count: number, firstId = 5000) =>
    Array.from({ length: count }, (_, index) =>
      event({
        id: firstId + index,
        title: `Berlin hack ${String(index + 1)}`,
        tags: ["ai"],
        payoff: 2,
        city: "Berlin",
        country: "Germany",
        locationText: "Berlin, Germany",
        ...later,
      }),
    );
  const tiersOf = (list: { tier: string }[]) =>
    list.reduce<Record<string, number>>((counts, { tier }) => {
      counts[tier] = (counts[tier] ?? 0) + 1;
      return counts;
    }, {});

  it("scores nearby events even when online programmes flood the pre-rank (the reported bug)", () => {
    const events = [...onlineFellowships(200), ...athensMeetups(30)];
    const order = candidatesFor(profile, events, new Map(), now);
    expect(order).toHaveLength(230);
    // Every meetup pre-ranks below every fellowship: without sharing, the top 100 is all online.
    const top = order.slice(0, TOP_CANDIDATES);
    expect(tiersOf(top).local).toBe(Math.floor(TOP_CANDIDATES / 3));
    expect(tiersOf(order.slice(0, CRON_CANDIDATES)).local).toBe(30);
    // The nearby places go to the best nearby events, in pre-rank order.
    expect(top.filter(({ tier }) => tier === "local").map(({ event: item }) => item.id)).toEqual(
      Array.from({ length: Math.floor(TOP_CANDIDATES / 3) }, (_, index) => index + 1),
    );
    // Online keeps the open places: it still leads the list and holds two thirds of the cut.
    expect(order[0]?.tier).toBe("online");
  });

  it("shows those nearby events in For you once the top 50 is scored", () => {
    const events = [...onlineFellowships(200), ...athensMeetups(30)];
    const top = candidatesFor(profile, events, new Map(), now).slice(0, TOP_CANDIDATES);
    const scored = top.map(({ event: item }) => ({
      eventId: item.id,
      score: item.isOnline ? 6 : 8,
      reason: "r",
      model: "haiku" as const,
      profileHash: profile.profileHash,
      scoredAt: now.toISOString(),
    }));
    const query: FeedQuery = { view: "all", min: 0, types: [], format: null };
    const feed = buildFeed(profile, events, new Map(), scored, now, query);
    expect(feed.scoringState).toBe("ready");
    expect(feed.items[0]?.tier).toBe("local");
    expect(feed.items.filter(({ tier }) => tier === "local")).toHaveLength(16);
    const nearby = buildFeed(profile, events, new Map(), scored, now, {
      ...query,
      format: "local",
    });
    expect(nearby.items).toHaveLength(16);
  });

  it("holds every format's share in every prefix, with three formats", () => {
    const traveller = { ...profile, formats: ["local", "online", "travel"] as Profile["formats"] };
    const events = [...onlineFellowships(120), ...athensMeetups(25), ...berlinHacks(60)];
    const order = candidatesFor(traveller, events, new Map(), now);
    const available = tiersOf(order);
    const seen: Record<string, number> = {};
    order.forEach(({ tier }, index) => {
      seen[tier] = (seen[tier] ?? 0) + 1;
      for (const bucket of ["online", "local", "abroad"]) {
        const floor = Math.min(Math.floor((index + 1) / 4), available[bucket] ?? 0);
        expect(seen[bucket] ?? 0).toBeGreaterThanOrEqual(floor);
      }
    });
    expect(new Set(order.map(({ event: item }) => item.id)).size).toBe(order.length);
  });

  it("keeps plain pre-rank order when only one format has candidates", () => {
    const nearbyOnly = { ...profile, formats: ["local"] as Profile["formats"] };
    const events = [...onlineFellowships(10), ...athensMeetups(5)];
    const order = candidatesFor(nearbyOnly, events, new Map(), now);
    expect(order.map(({ event: item }) => item.id)).toEqual([1, 2, 3, 4, 5]);
    const candidates = candidatesFor(profile, events, new Map(), now);
    const online = candidates.filter(({ tier }) => tier === "online");
    expect(shareByFormat(online, false)).toEqual(online);
  });

  it("lets a format fill the open places when the other runs out", () => {
    const order = candidatesFor(
      profile,
      [...onlineFellowships(60), ...athensMeetups(3)],
      new Map(),
      now,
    );
    expect(tiersOf(order.slice(0, TOP_CANDIDATES))).toEqual({ online: 47, local: 3 });
  });

  it("still puts the user's own links first", () => {
    const events = [...onlineFellowships(40), ...athensMeetups(10)];
    const order = candidatesFor(profile, events, new Map(), now, new Set([10, 1039]));
    expect(order.slice(0, 2).map(({ event: item }) => item.id)).toEqual([1039, 10]);
  });
});

describe("For you order on equal scores", () => {
  it("puts nearby before online before further away", () => {
    const traveller = { ...profile, formats: ["local", "online", "travel"] as Profile["formats"] };
    const events = [
      event({ id: 1, isOnline: true, city: null, country: null, locationText: "Online" }),
      event({ id: 2, city: "Berlin", country: "Germany", locationText: "Berlin, Germany" }),
      event({ id: 3, city: "Athens", country: "Greece" }),
      event({ id: 4, isOnline: true, city: null, country: null, locationText: "Online" }),
    ];
    const scored = [1, 2, 3, 4].map((eventId) => ({
      eventId,
      score: eventId === 4 ? 9 : 8,
      reason: "r",
      model: "haiku" as const,
      profileHash: traveller.profileHash,
      scoredAt: now.toISOString(),
    }));
    const query: FeedQuery = { view: "all", min: 0, types: [], format: null };
    const feed = buildFeed(traveller, events, new Map(), scored, now, query);
    // A higher score still wins; the 8s tie and go nearby, online, abroad.
    expect(feed.items.map(({ event: item, tier }) => `${String(item.id)}:${tier}`)).toEqual([
      "4:online",
      "3:local",
      "1:online",
      "2:abroad",
    ]);
  });
});
