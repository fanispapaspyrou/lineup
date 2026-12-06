import { describe, expect, it } from "vitest";
import type { FeedEvent } from "../shared/api.ts";
import { OPPORTUNITY_TYPES, type Profile } from "../shared/profile.ts";
import { buildAskAiPrompt, chatGptUrl, claudeUrl } from "./ask-ai.ts";

const event: FeedEvent = {
  id: 601,
  title: "Philoxenia by Hustle Hours",
  type: "fellowship",
  organiser: "Hustle Hours",
  url: "https://philoxenia.hustlehours.com/el",
  registerUrl: "https://philoxenia.hustlehours.com/apply",
  startsAt: "2027-04-10T09:00:00.000Z",
  endsAt: "2027-04-24T18:00:00.000Z",
  timezone: "America/Los_Angeles",
  locationText: "San Francisco",
  city: "San Francisco",
  country: "US",
  isOnline: false,
  accessType: "application",
  applyDeadline: "2027-02-01T21:59:59.000Z",
  resultsDate: null,
  cost: "Free",
  travelSupport: "Accommodation covered",
  prizes: null,
  eligibility: "Aged 15 to 25, based anywhere in Europe",
  selectivity: "Limited spots",
  summary: "Two-week SF founder residency alongside YC founders.",
  tags: ["startups", "ai"],
  unverifiedFields: [],
  tier: "abroad",
  score: 9,
  reason: "Two-week San Francisco founder programme with YC founders.",
  scoreParts: { fit: 3, payoff: 3, handsOn: 2, logistics: 1, eligible: true },
  scoreSource: "llm",
  status: null,
  addedByMe: true,
  goingCount: 0,
};

const profile: Profile = {
  id: "user-secret-id",
  displayName: "Alex Private Name",
  age: 18,
  cityId: "athens",
  stage: "undergrad",
  opportunityTypes: [...OPPORTUNITY_TYPES],
  formats: ["local", "travel"],
  interests: ["ai", "startups"],
  goals: "Found a tech startup and meet high-value builders",
  socialUrl: "https://github.com/alex-private",
  showGoing: false,
  digestFrequency: "weekly",
  profileHash: "abc123",
  onboardedAt: "2026-12-06T10:00:00.000Z",
};

describe("buildAskAiPrompt", () => {
  it("includes event facts, links, and non-identifying profile preferences without leaking PII", () => {
    const prompt = buildAskAiPrompt(event, profile);
    expect(prompt).toContain("Event: Philoxenia by Hustle Hours");
    expect(prompt).toContain("Link: https://philoxenia.hustlehours.com/el");
    expect(prompt).toContain("Registration link: https://philoxenia.hustlehours.com/apply");
    expect(prompt).toContain("Travel support: Accommodation covered");
    expect(prompt).toContain("Selectivity: Limited spots");
    expect(prompt).toContain("Lineup match: 9/10");
    expect(prompt).toContain("Age: 18");
    expect(prompt).toContain("City: Athens, Greece");
    expect(prompt).toContain("Formats: in person nearby, willing to travel");
    expect(prompt).toContain("Interests: ai, startups");
    expect(prompt).toContain("Goal: Found a tech startup and meet high-value builders");
    // Must not leak private identifiers, display name, or social link.
    expect(prompt).not.toContain("user-secret-id");
    expect(prompt).not.toContain("Alex Private Name");
    expect(prompt).not.toContain("github.com/alex-private");
  });

  it("includes unverified fields so the user's AI knows what to double-check", () => {
    const prompt = buildAskAiPrompt(
      { ...event, unverifiedFields: ["date", "cost", "deadline"] },
      profile,
    );
    expect(prompt).toContain("Unverified (check the event page): date, cost, deadline");
  });

  it("works cleanly when profile is null and hides quick-match scores", () => {
    const prompt = buildAskAiPrompt(
      { ...event, registerUrl: event.url, scoreSource: "quick", reason: null },
      null,
    );
    expect(prompt).not.toContain("Registration link:");
    expect(prompt).not.toContain("Lineup match:");
    expect(prompt).not.toContain("About me:");
  });
});

describe("chatGptUrl and claudeUrl", () => {
  it("builds pre-filled ChatGPT and Claude URLs and clamps huge prompts", () => {
    const prompt = buildAskAiPrompt(event, profile);
    const gpt = new URL(chatGptUrl(prompt));
    const claude = new URL(claudeUrl(prompt));
    expect(gpt.origin + gpt.pathname).toBe("https://chatgpt.com/");
    expect(gpt.searchParams.get("q")).toBe(prompt);
    expect(claude.origin + claude.pathname).toBe("https://claude.ai/new");
    expect(claude.searchParams.get("q")).toBe(prompt);

    const huge = "x".repeat(5000);
    expect(
      encodeURIComponent(new URL(chatGptUrl(huge)).searchParams.get("q") ?? "").length,
    ).toBeLessThanOrEqual(3500);
    // Greek text expands 6x when percent-encoded; URL length must stay bounded without splitting surrogates.
    const greekWithEmoji = "Ρομποτική 🚀 ".repeat(400);
    const clamped = new URL(claudeUrl(greekWithEmoji)).searchParams.get("q") ?? "";
    expect(encodeURIComponent(clamped).length).toBeLessThanOrEqual(3500);
    expect(clamped.endsWith("…")).toBe(true);
    // No lone UTF-16 surrogates.
    expect(/[\uD800-\uDFFF]/.test(clamped.replace(/\p{Extended_Pictographic}/gu, ""))).toBe(false);
  });
});
