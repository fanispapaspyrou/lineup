import { useState } from "react";
import { coverFacts } from "../lib/cover.ts";
import { INTERESTS, sampleLineup, type Interest } from "../lib/sample-lineup.ts";
import { keyDate, typeAndPlace } from "../lib/ticket.ts";
import { CoverDeck } from "./CoverDeck.tsx";
import { ScoreBadge } from "./EventCover.tsx";
import { ArrowIcon } from "./icons.tsx";
import { ghostLook } from "./ui.tsx";

const arrowClass = `flex size-11 shrink-0 items-center justify-center rounded-full transition-[box-shadow,scale] duration-150 ease-out active:scale-95 ${ghostLook}`;

/**
 * The landing's live lineup: press an interest and the same five events are scored again, the best
 * one walking to the front; turn the deck to read why each got its score.
 */
export function SampleLineup() {
  const [picks, setPicks] = useState<Interest[]>(["Robotics", "AI"]);
  const [chosen, setChosen] = useState<number | null>(null);
  const events = sampleLineup(picks);
  const at = Math.max(
    0,
    events.findIndex((event) => event.id === chosen),
  );
  const front = events[at];

  const toggle = (interest: Interest) => {
    setChosen(null);
    setPicks((current) => {
      if (!current.includes(interest)) return [...current, interest];
      // Something has to be picked, or there is nothing to score for.
      return current.length === 1 ? current : current.filter((pick) => pick !== interest);
    });
  };
  const turn = (by: number) => {
    setChosen(events[(at + by + events.length) % events.length]?.id ?? null);
  };

  if (front === undefined) return null;
  const { type, where } = typeAndPlace(front);
  const key = keyDate(front);
  return (
    <div data-testid="sample-lineup">
      <CoverDeck
        items={events.map((event) => ({
          id: event.id,
          type: event.type,
          title: event.title,
          facts: coverFacts(event),
          badge: <ScoreBadge event={event} />,
        }))}
        front={front.id}
        onPick={setChosen}
      />
      <div className="mx-auto mt-7 flex max-w-3xl items-center justify-between gap-3 px-4 sm:gap-6">
        <button
          type="button"
          aria-label="Previous event"
          className={arrowClass}
          onClick={() => {
            turn(-1);
          }}
        >
          <ArrowIcon className="size-5 rotate-180" />
        </button>
        <div
          aria-live="polite"
          data-testid="sample-details"
          className="flex min-h-32 min-w-0 flex-1 flex-col justify-center text-center sm:min-h-24"
        >
          <div key={front.id} className="animate-rise">
            <h2 className="sr-only">
              {front.title}, {front.score} out of 10
            </h2>
            <p className="text-balance text-dim">
              {type}
              {where}
              {key !== null && `. ${key.label} ${key.day} ${key.month}`}
            </p>
            <p className="mt-1 text-balance text-lg font-medium">{front.reason}</p>
          </div>
        </div>
        <button
          type="button"
          aria-label="Next event"
          className={arrowClass}
          onClick={() => {
            turn(1);
          }}
        >
          <ArrowIcon className="size-5" />
        </button>
      </div>
      <div className="mt-6 flex flex-col items-center gap-2.5 px-4">
        <p className="text-dim">Sample events. Change what you're into:</p>
        <div
          role="group"
          aria-label="Score the sample events for"
          className="flex gap-1 rounded-control bg-surface-2 p-1"
        >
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
                className={`min-h-11 rounded-[9px] px-3.5 font-semibold transition-[background-color,color,box-shadow] duration-150 max-[22rem]:px-2.5 sm:px-6 ${
                  on ? "bg-surface text-fg shadow-tile" : "text-dim hover:text-fg"
                }`}
              >
                {interest}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
