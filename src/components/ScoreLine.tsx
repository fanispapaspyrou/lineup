import type { CSSProperties } from "react";
import { PART_COLOR, SCORE_PARTS } from "../lib/score-parts.ts";
import { billing, scoreLabel } from "../lib/ticket.ts";
import type { FeedEvent } from "../shared/api.ts";

/** The score numeral: green from 8 up, ink below, a dash while the AI score is pending. */
export function ScoreNumeral({ event, className = "" }: { event: FeedEvent; className?: string }) {
  const bill = billing(event);
  const display = bill === "pencilled" ? "–" : event.score;
  const tone =
    bill === "headliner" ? "text-accent-text" : bill === "pencilled" ? "text-dim" : "text-fg";
  return (
    /* Keyed, so a new score replays the arrival (it rolls up one step, like a blind). */
    <span className="block overflow-hidden">
      <span
        key={`${event.scoreSource}-${String(display)}`}
        className={`type-display block animate-settle leading-numeral tabular-nums ${tone} ${className}`}
        data-testid="score"
      >
        {display}
      </span>
    </span>
  );
}

/**
 * A score drawn as a line: a tenth of the width per point, in the colours of the four questions
 * that earned it. A capped score keeps their proportions and stops where the score does.
 */
export function ScoreLine({ event }: { event: FeedEvent }) {
  const pending = event.scoreSource === "quick";
  const score = pending ? 0 : event.score;
  const parts = event.scoreParts;
  const earned =
    parts === null
      ? []
      : SCORE_PARTS.map((part) => ({ key: part.key, points: parts[part.key] })).filter(
          (part) => part.points > 0,
        );
  return (
    <div role="img" aria-label={scoreLabel(event)} className="score-line">
      {score > 0 && (
        <span className="score-fill" style={{ "--score": score } as CSSProperties}>
          {earned.length === 0 ? (
            <span className="flex-1 bg-part-fit" />
          ) : (
            earned.map((part) => (
              <span key={part.key} className={PART_COLOR[part.key]} style={{ flex: part.points }} />
            ))
          )}
        </span>
      )}
      <ScoreNumeral event={event} className={`text-[1.625rem] ${score > 0 ? "pl-2.5" : ""}`} />
    </div>
  );
}
