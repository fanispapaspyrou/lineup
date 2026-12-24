import { useEffect, useRef, useState, type RefObject } from "react";
import { INTERESTS, sampleLineup, type Interest } from "../lib/sample-lineup.ts";
import { keyDate, typeAndPlace } from "../lib/ticket.ts";
import { useFlip } from "../lib/use-flip.ts";
import type { FeedEvent } from "../shared/api.ts";
import { ScoreMark } from "./ScoreMark.tsx";
import type { SiftHandle } from "./SiftField.tsx";

/** The first scan waits for the page to settle; a change of interests is answered at once. */
const FIRST_SCAN_MS = 700;

/** "Competition in Athens. Apply by 31 Oct" */
function sampleMeta(event: FeedEvent): string {
  const { type, where } = typeAndPlace(event);
  const key = keyDate(event);
  return `${type}${where}${key === null ? "" : `. ${key.label} ${key.day} ${key.month}`}`;
}

/** A sample event as one line of a lineup, for the pictures of the app on public pages. */
export function SampleRow({ event }: { event: FeedEvent }) {
  return (
    <div className="flex items-center gap-4">
      <ScoreMark event={event} />
      <div className="min-w-0">
        <p className="font-semibold leading-snug tracking-tight">{event.title}</p>
        <p className="text-dim">{sampleMeta(event)}</p>
      </div>
    </div>
  );
}

/**
 * The landing's live lineup: press an interest and the field behind it is scanned again, its lit
 * particles filling the new scores. Press an event to read why it got its score.
 */
export function SampleLineup({ field }: { field: RefObject<SiftHandle | null> }) {
  const [picks, setPicks] = useState<Interest[]>(["Robotics", "AI"]);
  /** The event whose reason shows; the best match until one is pressed. */
  const [chosen, setChosen] = useState<number | "none" | null>(null);
  const events = sampleLineup(picks);
  const best = events[0];
  const open = chosen ?? best?.id;
  const list = useFlip<HTMLOListElement>(events.map((event) => event.id).join(","));
  const scanned = useRef(false);

  useEffect(() => {
    const timer = window.setTimeout(
      () => {
        scanned.current = true;
        field.current?.fill(list.current);
      },
      scanned.current ? 0 : FIRST_SCAN_MS,
    );
    return () => {
      window.clearTimeout(timer);
    };
  }, [picks, field, list]);

  const toggle = (interest: Interest) => {
    // Something has to be picked, or there is nothing to score for.
    if (picks.length === 1 && picks.includes(interest)) return;
    setChosen(null);
    setPicks(
      picks.includes(interest) ? picks.filter((pick) => pick !== interest) : [...picks, interest],
    );
  };

  return (
    <div data-testid="sample-lineup" data-quiet>
      <p id="sample-for" className="text-dim">
        Sample events, scored for someone into
      </p>
      <div role="group" aria-labelledby="sample-for" className="-ml-1 mt-1 flex flex-wrap gap-x-1">
        {INTERESTS.map((interest) => {
          const on = picks.includes(interest);
          return (
            <button
              key={interest}
              type="button"
              aria-pressed={on}
              onClick={() => {
                toggle(interest);
              }}
              className={`min-h-11 rounded-control px-1 text-lg font-semibold underline decoration-2 underline-offset-[7px] transition-colors duration-150 not-last:mr-3 ${
                on
                  ? "text-fg decoration-fg"
                  : "text-dim decoration-transparent hover:text-fg hover:decoration-fg/30"
              }`}
            >
              {interest}
            </button>
          );
        })}
      </div>
      <p aria-live="polite" className="sr-only">
        {best !== undefined && `Best match: ${best.title}, ${String(best.score)} out of 10`}
      </p>
      <ol
        ref={list}
        aria-label="Sample lineup, best match first"
        className="mt-3 divide-y divide-fg/12 border-t border-fg/12"
      >
        {events.map((event) => {
          const shown = event.id === open;
          return (
            <li
              key={event.id}
              data-flip-id={event.id}
              className={`relative grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-5 py-3 transition-opacity duration-200 ${event.score < 4 && !shown ? "opacity-70 hover:opacity-100" : ""}`}
            >
              <ScoreMark event={event} />
              <div className="min-w-0">
                <button
                  type="button"
                  aria-expanded={shown}
                  onClick={() => {
                    setChosen(shown ? "none" : event.id);
                  }}
                  className="text-left text-lg font-semibold leading-snug tracking-tight after:absolute after:inset-0"
                >
                  {event.title}
                </button>
                <p className="text-dim">{sampleMeta(event)}</p>
                {shown && (
                  <p className="animate-rise pt-1 text-pretty text-fg-soft">{event.reason}</p>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
