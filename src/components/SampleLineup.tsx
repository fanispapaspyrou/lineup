import { useEffect, useRef, useState } from "react";
import { INTERESTS, sampleLineup, type Interest } from "../lib/sample-lineup.ts";
import { stubDate, typeAndPlace } from "../lib/ticket.ts";
import { useFlip } from "../lib/use-flip.ts";
import type { FeedEvent, UserEventStatus } from "../shared/api.ts";
import { EventCard, ScoreNumeral } from "./EventCard.tsx";

/** A ticket in the pile beside the best match: what, where, when and the score. */
function PileTicket({ event, className = "" }: { event: FeedEvent; className?: string }) {
  const { type, where } = typeAndPlace(event);
  const date = stubDate(event);
  return (
    <li className={`ticket-shell min-w-0 ${className}`} data-flip-id={event.id} data-ticket>
      <div className="ticket ticket-small flex h-full text-ink">
        <div className="ticket-body flex min-w-0 flex-1 flex-col justify-center gap-1 bg-paper px-4 py-3">
          <h3 className="type-display text-[1.625rem] leading-[0.95]">{event.title}</h3>
          <p>
            {type}
            {where}
            {date !== null && `, ${date.day} ${date.month}`}
          </p>
        </div>
        <div
          role="img"
          aria-label={`Score ${String(event.score)} out of 10`}
          className={`ticket-stub grid place-items-center ${event.score >= 8 ? "bg-ink text-accent" : "bg-paper"}`}
        >
          <ScoreNumeral event={event} className="text-[3.25rem]" />
        </div>
      </div>
    </li>
  );
}

/** Three tickets fanned like a hand of cards: the closing panel's picture of a good lineup. */
export function TicketHand() {
  const [first, second, third] = sampleLineup(["Startups", "AI", "Robotics"]);
  if (first === undefined || second === undefined || third === undefined) return null;
  return (
    <ul
      data-ui
      aria-hidden="true"
      className="ticket-hand on-ink flex max-w-xl flex-col gap-4 lg:max-w-none"
    >
      <PileTicket event={first} className="rotate-2" />
      <PileTicket event={second} className="-rotate-1" />
      <PileTicket event={third} className="rotate-1" />
    </ul>
  );
}

/**
 * The landing's live lineup, in the app's own tickets: press an interest and the same five events
 * are scored again and change places. Dismiss tears the top one off and the next takes its place.
 */
export function SampleLineup() {
  const [picks, setPicks] = useState<Interest[]>(["Robotics", "AI"]);
  const [statuses, setStatuses] = useState<ReadonlyMap<number, UserEventStatus | null>>(new Map());
  const events = sampleLineup(picks)
    .map((event) => ({ ...event, status: statuses.get(event.id) ?? null }))
    .filter((event) => event.status !== "dismissed");
  const [best, ...pile] = events;
  const list = useFlip<HTMLUListElement>(events.map((event) => event.id).join(","));

  // The pressed button leaves with its ticket: hand focus to the ticket (or button) that follows.
  const root = useRef<HTMLDivElement>(null);
  const moveFocus = useRef(false);
  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    root.current?.querySelector<HTMLElement>('[aria-label="Dismiss"], [data-deal]')?.focus();
  }, [statuses]);

  const toggle = (interest: Interest) => {
    setPicks((current) => {
      if (!current.includes(interest)) return [...current, interest];
      // Something has to be picked, or there is nothing to score for.
      return current.length === 1 ? current : current.filter((pick) => pick !== interest);
    });
  };

  return (
    <div ref={root} data-ui className="flex min-w-0 flex-col gap-3">
      <div
        role="group"
        aria-label="Score the sample events for"
        className="flex flex-wrap items-center gap-x-4 sm:gap-x-5"
      >
        <span className="font-bold">I'm into</span>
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
              className="group relative min-h-11 type-display text-[1.5rem] sm:text-display-md transition-[scale] duration-150 active:scale-95"
            >
              {interest}
              <span
                aria-hidden="true"
                className={`absolute inset-x-0 bottom-0.5 h-1.5 origin-left bg-ink transition-[scale] duration-200 ease-out ${on ? "scale-x-100" : "scale-x-0 group-hover:scale-x-30"}`}
              />
            </button>
          );
        })}
      </div>
      {best === undefined ? (
        <div className="flex min-h-64 flex-col items-start justify-center gap-4 bg-paper p-6">
          <p className="type-display text-display-lg">You dismissed all five.</p>
          <button
            type="button"
            data-deal
            onClick={() => {
              moveFocus.current = true;
              setStatuses(new Map());
            }}
            className="min-h-12 bg-ink px-6 font-semibold text-accent"
          >
            Deal them again
          </button>
        </div>
      ) : (
        <ul
          ref={list}
          data-hero-tickets
          className="grid gap-3 md:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]"
        >
          <EventCard
            key={best.id}
            event={best}
            sample
            className="md:row-span-4"
            onStatus={(event, status) => {
              moveFocus.current = status === "dismissed";
              setStatuses((current) => new Map(current).set(event.id, status));
            }}
          />
          {pile.map((event) => (
            <PileTicket key={event.id} event={event} />
          ))}
        </ul>
      )}
      <p>Five sample events, scored the way Lineup scores real ones.</p>
    </div>
  );
}
