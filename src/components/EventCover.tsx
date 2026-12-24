import { memo, useId } from "react";
import { COVER_HEIGHT, COVER_WIDTH, eventCover } from "../lib/cover.ts";
import { billing, scoreLabel } from "../lib/ticket.ts";
import type { FeedEvent } from "../shared/api.ts";

const STOPS = [0, 0.3, 0.68, 1];

/** An event's cover, filling whatever box it is given. Decoration: the words are always beside it. */
export const EventCover = memo(function EventCover({ type, id }: { type: string; id: number }) {
  const key = `cover${useId().replace(/[^\w-]/g, "")}`;
  const cover = eventCover(type, id);
  return (
    <svg
      aria-hidden="true"
      viewBox={`0 0 ${String(COVER_WIDTH)} ${String(COVER_HEIGHT)}`}
      preserveAspectRatio="xMidYMid slice"
      className="block size-full"
    >
      <defs>
        <linearGradient id={`${key}b`} x1="0" y1="0" x2="1" y2="1">
          <stop stopColor={cover.back[0]} />
          <stop offset="1" stopColor={cover.back[1]} />
        </linearGradient>
        <linearGradient id={key} gradientTransform={`rotate(${String(cover.angle)} .5 .5)`}>
          {cover.light.map((color, index) => (
            <stop key={index} offset={STOPS[index]} stopColor={color} />
          ))}
        </linearGradient>
      </defs>
      <rect width={COVER_WIDTH} height={COVER_HEIGHT} fill={`url(#${key}b)`} />
      {cover.shapes.map((shape, index) => {
        const turn = `rotate(${String(shape.turn)} ${String(shape.x)} ${String(shape.y)})`;
        return shape.kind === "box" ? (
          <rect
            key={index}
            x={shape.x - shape.w}
            y={shape.y - shape.h}
            width={shape.w * 2}
            height={shape.h * 2}
            rx={shape.w * 0.3}
            transform={turn}
            fill={`url(#${key})`}
          />
        ) : (
          <ellipse
            key={index}
            cx={shape.x}
            cy={shape.y}
            rx={shape.w}
            ry={shape.h}
            transform={turn}
            fill={`url(#${key})`}
          />
        );
      })}
    </svg>
  );
});

/** The score on its cover: a white tile, a dash while the AI score is pending. */
export function ScoreBadge({ event, small = false }: { event: FeedEvent; small?: boolean }) {
  const pending = billing(event) === "pencilled";
  return (
    <span
      role="img"
      aria-label={scoreLabel(event)}
      className={`flex items-center justify-center overflow-hidden bg-paper font-bold tracking-tight text-ink tabular-nums shadow-badge ${small ? "size-8 rounded-[10px] text-lg" : "size-11 rounded-control text-2xl"}`}
    >
      {/* Keyed, so a new score rolls in. */}
      <span
        key={`${event.scoreSource}-${String(event.score)}`}
        className="block animate-settle leading-none"
        data-testid="score"
      >
        {pending ? "–" : event.score}
      </span>
    </span>
  );
}
