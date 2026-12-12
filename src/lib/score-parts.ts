import type { ScoreParts } from "../shared/api.ts";

/** The four rubric parts in reading order, with their maximum. */
export const SCORE_PARTS = [
  { key: "fit", label: "Topic fit", max: 3 },
  { key: "payoff", label: "Payoff", max: 3 },
  { key: "handsOn", label: "Hands-on", max: 2 },
  { key: "logistics", label: "Getting there", max: 2 },
] as const;

export function partsLabel(parts: ScoreParts): string {
  return SCORE_PARTS.map(
    (part) => `${part.label} ${String(parts[part.key])} of ${String(part.max)}`,
  ).join(", ");
}
