import { describe, expect, it } from "vitest";
import { finishReason, fitReason } from "./reason.ts";

describe("finishReason", () => {
  it("leaves a complete reason alone", () => {
    expect(finishReason("Free, in Athens, and on your topic.")).toBe(
      "Free, in Athens, and on your topic.",
    );
  });

  it("ends a cut reason at its last finished clause", () => {
    expect(
      finishReason(
        "Healthtech accelerator: €25k first prize and Pfizer mentors. Needs a startup at least post-MVP; closes in 18 d…",
      ),
    ).toBe(
      "Healthtech accelerator: €25k first prize and Pfizer mentors. Needs a startup at least post-MVP.",
    );
  });

  it("doesn't take an abbreviation for the end of a sentence", () => {
    expect(
      finishReason(
        "Two-day robotics competition in Athens with hardware kits, e.g. Jetson boards, and a prize for the winning team in Athe…",
      ),
    ).toBe(
      "Two-day robotics competition in Athens with hardware kits, e.g. Jetson boards, and a prize for the winning team in…",
    );
    expect(
      finishReason("Funded summer school for students across Europe, incl. Athens and Thessal…"),
    ).toBe("Funded summer school for students across Europe, incl. Athens and…");
  });

  it("falls back to the last whole word when there is no clause to end on", () => {
    expect(finishReason("Paid 12-month AI and automation internship, open to curre…")).toBe(
      "Paid 12-month AI and automation internship, open to…",
    );
  });
});

describe("fitReason", () => {
  it("never exceeds the limit or splits a word", () => {
    const long = "word ".repeat(60).trim();
    const fitted = fitReason(long, 140);
    expect(fitted.length).toBeLessThanOrEqual(140);
    expect(fitted).toMatch(/word…$/);
  });
});
