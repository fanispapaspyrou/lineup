import { billing, scoreLabel } from "../lib/ticket.ts";
import type { FeedEvent } from "../shared/api.ts";

const SIZE = {
  md: { number: "text-[2.125rem]", dots: "grid-cols-5 gap-[3px]", dot: "size-[5px]" },
  lg: { number: "text-[3.5rem]", dots: "grid-cols-10 gap-1", dot: "size-[7px]" },
} as const;

/**
 * The score and its ten dots, as many lit as points. The accent belongs to this and to the
 * particles that become it (lib/sift.ts), and only for what fits: 8 and up.
 */
export function ScoreMark({ event, size = "md" }: { event: FeedEvent; size?: keyof typeof SIZE }) {
  const pending = billing(event) === "pencilled";
  const look = SIZE[size];
  const tone = pending ? "text-dim" : event.score >= 8 ? "text-accent" : "text-fg";
  return (
    <span
      role="img"
      aria-label={scoreLabel(event)}
      data-score-mark
      className={`inline-flex w-fit shrink-0 flex-col ${size === "lg" ? "gap-2.5" : "gap-2"} ${tone}`}
    >
      {/* Keyed, so a new score rolls in. */}
      <span className="block overflow-hidden">
        <span
          key={`${event.scoreSource}-${String(event.score)}`}
          className={`block animate-settle font-semibold leading-none tracking-[-0.06em] tabular-nums ${look.number}`}
          data-testid="score"
        >
          {pending ? "–" : event.score}
        </span>
      </span>
      <span className={`grid w-fit ${look.dots}`}>
        {Array.from({ length: 10 }, (_, index) => (
          <span key={index} className={`rounded-full bg-fg/14 ${look.dot}`}>
            {!pending && index < event.score && (
              <span
                data-score-dot
                className="block size-full rounded-full bg-current transition-opacity duration-150"
              />
            )}
          </span>
        ))}
      </span>
    </span>
  );
}
