import { SCORE_PARTS } from "../lib/score-parts.ts";
import type { ScoreParts } from "../shared/api.ts";

/** The four questions behind a score, one bar each, split into the points it can earn. */
export function ScoreBars({ parts }: { parts: ScoreParts }) {
  return (
    <dl className="flex flex-col gap-2.5">
      {SCORE_PARTS.map((part) => (
        <div key={part.key} className="grid grid-cols-[7rem_1fr_2rem] items-center gap-3">
          <dt className="text-dim">{part.label}</dt>
          <dd aria-hidden="true" className="flex gap-1">
            {Array.from({ length: part.max }, (_, index) => (
              <span
                key={index}
                className={`h-1.5 flex-1 rounded-pill transition-colors duration-300 ${index < parts[part.key] ? "bg-accent" : "bg-rule"}`}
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
