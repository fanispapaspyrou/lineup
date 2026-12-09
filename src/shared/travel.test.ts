import { describe, expect, it } from "vitest";
import { hasTravelFunding } from "./travel.ts";

describe("hasTravelFunding", () => {
  it("rejects phrases that say there is no funding (seen in live extractions)", () => {
    for (const text of [
      "None: participants cover their own travel and accommodation",
      "Not offered at this time",
      "None; travel and travel costs are not covered",
      "no travel reimbursements; sleeping areas provided at the venue",
      "Travel not included for Team 2027 tickets",
      "Attendees travel at their own expense",
      "Participants are responsible for their own travel",
      "Travel reimbursement is not available",
      "We cannot offer travel reimbursement",
      "Unfortunately no travel reimbursement this year",
      "Participants pay their own travel",
      "",
      null,
    ]) {
      expect(hasTravelFunding(text), String(text)).toBe(false);
    }
  });

  it("keeps real or partial funding, even with a caveat", () => {
    for (const text of [
      "Partial travel reimbursement for hackers coming from outside the region",
      "Travel reimbursements for those travelling far (reimbursement may not be available to non-Canadian students)",
      "Travel assistance for eligible participants; accommodation assistance, not necessarily free",
      "Flights covered; hotel not included",
      "Relocation support",
      "No-cost accommodation for finalists",
      "Travel stipend up to $500, accommodation not provided",
      "Accommodation provided, travel not covered",
    ]) {
      expect(hasTravelFunding(text), text).toBe(true);
    }
  });
});
