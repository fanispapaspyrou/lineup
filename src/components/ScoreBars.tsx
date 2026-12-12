import { partsLabel, SCORE_PARTS } from "../lib/score-parts.ts";
import type { ScoreParts } from "../shared/api.ts";

/**
 * The score's four parts as four short segmented tracks: read the shape at a glance, read the
 * labels in the details panel. `onAccent` inverts it for the amber stub.
 */
export function ScoreBars({
  parts,
  onAccent = false,
  className = "",
}: {
  parts: ScoreParts;
  onAccent?: boolean;
  className?: string;
}) {
  const on = onAccent ? "bg-ground" : "bg-fg";
  const off = onAccent ? "bg-ground/15" : "bg-fg/12";
  return (
    <span
      role="img"
      aria-label={partsLabel(parts)}
      title={partsLabel(parts)}
      className={`flex w-14 flex-col gap-1 ${className}`}
    >
      {SCORE_PARTS.map((part) => (
        // Each track is a third (or half) of the way per point, so 3/3 and 2/2 both read as full.
        <span key={part.key} className="flex h-1.5 gap-0.5">
          {Array.from({ length: part.max }, (_, index) => (
            <span
              key={index}
              className={`flex-1 rounded-[1px] ${index < parts[part.key] ? on : off}`}
            />
          ))}
        </span>
      ))}
    </span>
  );
}
