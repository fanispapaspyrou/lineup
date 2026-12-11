import { describe, expect, it } from "vitest";
import { negligiblePrizes, prizesPending } from "./prizes.js";

describe("negligiblePrizes", () => {
  it("is true for certificates, swag and token cash (issue #45 answer-key pages)", () => {
    expect(negligiblePrizes("$35 in cash: 1st $20, 2nd $10, 3rd $5")).toBe(true);
    expect(
      negligiblePrizes(
        "₹ 1,000 in prizes: ₹ 1,000 in cash for 1 winner, plus a premium certificate",
      ),
    ).toBe(true);
    expect(
      negligiblePrizes(
        "Non-cash: Butt Networks certificates for 1st to 3rd place and three special awards",
      ),
    ).toBe(true);
    expect(negligiblePrizes("6 non-cash prizes (Certificates of Recognition)")).toBe(true);
    expect(negligiblePrizes("$0 in cash for Grand Prize, Second and Third Place")).toBe(true);
    expect(negligiblePrizes("$50 in prizes: Champion $25, 1st Runner-up $15")).toBe(true);
    expect(negligiblePrizes("1 non-cash prize: Steel City Codes Shirt")).toBe(true);
  });

  it("is false for real amounts, valuable non-cash prizes and anything unknown", () => {
    expect(negligiblePrizes("$500")).toBe(false);
    expect(negligiblePrizes("€ 500 in cash plus non-monetary special recognition awards")).toBe(
      false,
    );
    expect(negligiblePrizes("$100 in Artstrio credits for Best AI Project; certificates")).toBe(
      false,
    );
    expect(negligiblePrizes("3 non-cash prizes: Mac Studio (valued at $3,799)")).toBe(false);
    expect(negligiblePrizes("30,000+ INR prize pool; Google certificate")).toBe(false);
    expect(negligiblePrizes("₹5,00,000 in prizes")).toBe(false);
    // Other currencies and points it can't read, and prizes still to come, are unknown.
    expect(negligiblePrizes("1st 40,000 SATS; 2nd 30,000 SATS")).toBe(false);
    expect(negligiblePrizes("Prize pool to be announced")).toBe(false);
    expect(negligiblePrizes("1 non-cash prize, to be determined")).toBe(false);
    expect(negligiblePrizes("OffSec Course & Certification Bundle for every team member")).toBe(
      false,
    );
    expect(negligiblePrizes("Lovable Pro for top 3 teams: 3, 2 and 1 months")).toBe(false);
    // Devpost's bare count is a placeholder; other prizes or valuable items make it unknown.
    expect(negligiblePrizes("1 non-cash prize (Best Overall Hack)")).toBe(false);
    expect(negligiblePrizes("1 non-cash prize")).toBe(false);
    expect(negligiblePrizes("Tiered prizes per track from industry judges, plus swag")).toBe(false);
    expect(negligiblePrizes("7 non-cash prizes, including ElevenLabs Scale plan")).toBe(false);
    expect(negligiblePrizes("Arduino + $50 gift card per winning team member")).toBe(false);
    expect(negligiblePrizes("6 non-cash prizes: AI Engineer interviews")).toBe(false);
    expect(negligiblePrizes("12 non-cash prizes: certificates and book chapter publication")).toBe(
      false,
    );
    // Reviewer cases: European thousands, scales, Devpost's sidebar, cash with no amount.
    expect(negligiblePrizes("€2.500 for the winner")).toBe(false);
    expect(negligiblePrizes("1.500 €")).toBe(false);
    expect(negligiblePrizes("1.200 ευρώ")).toBe(false);
    expect(negligiblePrizes("₹2 Lakh prize pool")).toBe(false);
    expect(negligiblePrizes("INR 1.5 lakhs")).toBe(false);
    expect(negligiblePrizes("$1M in prizes")).toBe(false);
    expect(negligiblePrizes("$1 million")).toBe(false);
    expect(negligiblePrizes("$0 in cash, 3 non-cash prizes")).toBe(false);
    expect(negligiblePrizes("$50 in cash plus 1 non-cash prize")).toBe(false);
    expect(negligiblePrizes("Trophies and cash awards for the top 3 teams")).toBe(false);
    expect(negligiblePrizes("Certificates and cash rewards")).toBe(false);
    expect(negligiblePrizes(null)).toBe(false);
    expect(negligiblePrizes("")).toBe(false);
  });
});

describe("prizesPending", () => {
  it("is true only for prizes still to be announced", () => {
    expect(prizesPending("Prize pool to be announced")).toBe(true);
    expect(prizesPending("TBA")).toBe(true);
    expect(prizesPending("Prizes will be announced soon")).toBe(true);
    expect(prizesPending("$500")).toBe(false);
    // "Winners to be announced" is about the winners, not the prizes.
    expect(prizesPending("Certificates; winners to be announced on 5 May")).toBe(false);
    expect(negligiblePrizes("Certificates; winners to be announced on 5 May")).toBe(true);
    expect(prizesPending(null)).toBe(false);
  });
});
