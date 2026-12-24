import type { FeedEvent, ScoreParts } from "../shared/api.ts";

/** Interests a visitor can press on the landing page. */
export const INTERESTS = ["AI", "Robotics", "Startups", "Design"] as const;
export type Interest = (typeof INTERESTS)[number];

interface SampleAct {
  event: Pick<FeedEvent, "id" | "title" | "type" | "isOnline" | "startsAt" | "endsAt"> & {
    place: string;
    applyDeadline: string | null;
  };
  /** Shown when none of the picked interests fit. */
  otherwise: { score: number; why: string };
  fit: Partial<Record<Interest, { score: number; why: string }>>;
}

// Synthetic, labelled as samples on the page.
const ACTS: readonly SampleAct[] = [
  {
    event: {
      id: -1,
      title: "Autonomous robotics cup",
      type: "competition",
      isOnline: false,
      place: "Athens",
      startsAt: "2027-11-20T08:00:00Z",
      endsAt: "2027-11-21T16:00:00Z",
      applyDeadline: "2027-10-31T21:59:00Z",
    },
    otherwise: { score: 2, why: "In Athens, but robotics isn't one of your interests." },
    fit: {
      Robotics: {
        score: 9,
        why: "You want to win a robotics competition this year, and this one is in Athens.",
      },
      AI: { score: 5, why: "Some machine vision, but most of the points are for hardware." },
    },
  },
  {
    event: {
      id: -2,
      title: "48-hour AI build sprint",
      type: "hackathon",
      isOnline: true,
      place: "Online",
      startsAt: "2027-10-15T15:00:00Z",
      endsAt: "2027-10-17T15:00:00Z",
      applyDeadline: null,
    },
    otherwise: { score: 3, why: "Easy to join from home, but the topic isn't yours." },
    fit: {
      AI: {
        score: 8,
        why: "AI is your top interest, you ship something, and you can join from home.",
      },
      Startups: { score: 5, why: "Good for a first prototype, with no investors in the room." },
    },
  },
  {
    event: {
      id: -3,
      title: "Founder fellowship, autumn cohort",
      type: "fellowship",
      isOnline: true,
      place: "Online",
      startsAt: "2027-11-01T09:00:00Z",
      endsAt: null,
      applyDeadline: "2027-10-10T21:59:00Z",
    },
    otherwise: { score: 3, why: "Funded and remote, but it's for people starting a company." },
    fit: {
      Startups: {
        score: 9,
        why: "You want to start a company this year. It's funded, and it's remote.",
      },
      Design: { score: 5, why: "They take designers, if you already have a co-founder." },
      AI: { score: 5, why: "Many AI teams get in, but you need a company idea first." },
    },
  },
  {
    event: {
      id: -4,
      title: "Interface design conference",
      type: "conference",
      isOnline: false,
      place: "Lisbon",
      startsAt: "2027-10-06T08:00:00Z",
      endsAt: "2027-10-07T16:00:00Z",
      applyDeadline: null,
    },
    otherwise: { score: 2, why: "A flight to Lisbon for a topic you didn't pick." },
    fit: {
      Design: { score: 8, why: "Design is your focus, and travel grants cover the flight." },
      Startups: { score: 4, why: "Useful talks, but a long way to go for them." },
    },
  },
  {
    event: {
      id: -5,
      title: "Agents in production meetup",
      type: "meetup",
      isOnline: false,
      place: "Athens",
      startsAt: "2027-10-21T16:00:00Z",
      endsAt: "2027-10-21T19:00:00Z",
      applyDeadline: null,
    },
    otherwise: { score: 3, why: "Free and nearby, but off your topics." },
    fit: {
      AI: { score: 6, why: "On topic, free and in Athens, but it's talks only." },
      Startups: { score: 5, why: "Founders go, though the talks are for engineers." },
      Robotics: { score: 4, why: "One robotics talk out of five." },
    },
  },
];

const PARTS: Record<number, ScoreParts> = {
  9: { fit: 3, payoff: 3, handsOn: 2, logistics: 1, eligible: true },
  8: { fit: 3, payoff: 2, handsOn: 1, logistics: 2, eligible: true },
  6: { fit: 3, payoff: 1, handsOn: 0, logistics: 2, eligible: true },
  5: { fit: 2, payoff: 1, handsOn: 1, logistics: 1, eligible: true },
  4: { fit: 1, payoff: 1, handsOn: 0, logistics: 2, eligible: true },
  3: { fit: 0, payoff: 1, handsOn: 0, logistics: 2, eligible: true },
  2: { fit: 0, payoff: 1, handsOn: 0, logistics: 1, eligible: true },
};

/** The sample events scored for these interests, best first; ties keep their listed order. */
export function sampleLineup(picks: readonly Interest[]): FeedEvent[] {
  return ACTS.map((act) => {
    let best = act.otherwise;
    for (const pick of picks) {
      const fit = act.fit[pick];
      if (fit !== undefined && fit.score > best.score) best = fit;
    }
    const { place, ...facts } = act.event;
    return {
      ...facts,
      organiser: null,
      url: "https://example.com",
      registerUrl: null,
      timezone: "Europe/Athens",
      locationText: place,
      city: facts.isOnline ? null : place,
      country: null,
      accessType: facts.applyDeadline === null ? ("open" as const) : ("application" as const),
      resultsDate: null,
      cost: null,
      travelSupport: null,
      prizes: null,
      eligibility: null,
      selectivity: null,
      summary: null,
      tags: [],
      unverifiedFields: [],
      tier: facts.isOnline ? ("online" as const) : ("local" as const),
      score: best.score,
      reason: best.why,
      scoreParts: PARTS[best.score] ?? null,
      scoreSource: "llm" as const,
      status: null,
      addedByMe: false,
      goingCount: 0,
    };
  }).sort((a, b) => b.score - a.score);
}
