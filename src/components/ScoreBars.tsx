import { PART_COLOR, SCORE_PARTS } from "../lib/score-parts.ts";
import type { ScoreParts } from "../shared/api.ts";

/** The four questions behind a score, each in its colour on the line, split into its points. */
export function ScoreBars({ parts }: { parts: ScoreParts }) {
  return (
    <dl className="flex flex-col gap-2">
      {SCORE_PARTS.map((part) => (
        <div key={part.key} className="grid grid-cols-[7rem_1fr_2rem] items-center gap-3">
          <dt className="text-dim">{part.label}</dt>
          <dd aria-hidden="true" className="flex gap-0.5">
            {Array.from({ length: part.max }, (_, index) => (
              <span
                key={index}
                className={`h-[7px] flex-1 transition-colors duration-300 ${index < parts[part.key] ? PART_COLOR[part.key] : "bg-rule"}`}
              />
            ))}
          </dd>
          <dd className="text-right font-semibold tabular-nums">
            {parts[part.key]}/{part.max}
          </dd>
        </div>
      ))}
    </dl>
  );
}
