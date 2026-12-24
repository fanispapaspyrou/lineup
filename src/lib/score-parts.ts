/** The four rubric parts in reading order, with their maximum. */
export const SCORE_PARTS = [
  { key: "fit", label: "Topic fit", max: 3 },
  { key: "payoff", label: "Payoff", max: 3 },
  { key: "handsOn", label: "Hands-on", max: 2 },
  { key: "logistics", label: "Getting there", max: 2 },
] as const;

/** One colour per question, the same wherever a score is drawn. */
export const PART_COLOR = {
  fit: "bg-part-fit",
  payoff: "bg-part-payoff",
  handsOn: "bg-part-hands",
  logistics: "bg-part-there",
} as const satisfies Record<(typeof SCORE_PARTS)[number]["key"], string>;
