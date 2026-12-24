import { describe, expect, it } from "vitest";
import { eventFacts, shortPrize } from "./facts.ts";
import { sampleLineup } from "./sample-lineup.ts";

describe("event facts", () => {
  it.each([
    ["$25,000 in prizes", "$25k"],
    ["€10k prizes", "€10k"],
    ["€10.000", "€10k"],
    ["€10 000", "€10k"],
    ["20.000 €", "€20k"],
    ["10,000 EUR", "€10k"],
    ["$10,000USD", "$10k"],
    ["€1.500 for the winner", "€1.5k"],
    ["$1.5 million", "$1.5m"],
    ["$2 million", "$2m"],
    ["500€ + goodies", "€500"],
    ["£750", "£750"],
    ["€10,000 and lab internships", "€10k"],
  ])("shortens %s to %s", (prizes, short) => {
    expect(shortPrize(prizes)).toBe(short);
  });

  it.each([
    [null],
    ["Swag and mentoring"],
    ["€5,000 first, €2,000 second"],
    ["1st $5,000; 2nd 3,000; 3rd 1,000"],
    ["10.000€, plus $500 credits"],
    ["€5-10k"],
    ["€10k-20k"],
    ["up to €5,000"],
    ["$5000 in AWS credits"],
    ["$249 CRTP voucher"],
    ["$26,000+ in prizes since 2015"],
    ["CA$5,000"],
    ["R$ 5.000"],
    ["$5,000 CAD"],
    ["₹ 1,000"],
    ["$1,234,567"],
  ])("gives no prize for %s", (prizes) => {
    expect(shortPrize(prizes)).toBeNull();
  });

  it("gives a length only when both times are known", () => {
    const [event] = sampleLineup(["AI"]);
    if (event === undefined) throw new Error("no samples");
    const hours = (part: Partial<typeof event>) => eventFacts({ ...event, ...part }).hours;
    expect(hours({})).toBe(48);
    // A day without times, as normalize.ts stores it (Athens, summer).
    expect(hours({ startsAt: "2027-07-01T21:00:00Z", endsAt: "2027-07-02T20:59:59Z" })).toBeNull();
    expect(hours({ unverifiedFields: ["time"] })).toBeNull();
    expect(hours({ unverifiedFields: ["end date"] })).toBeNull();
    expect(hours({ endsAt: null })).toBeNull();
  });

  it("leaves out a prize the page didn't confirm", () => {
    const [cup] = sampleLineup(["Robotics"]);
    if (cup === undefined) throw new Error("no samples");
    expect(eventFacts(cup)).toEqual({ prize: "€10k", hours: 32 });
    expect(eventFacts({ ...cup, unverifiedFields: ["prizes"] }).prize).toBeNull();
  });
});
