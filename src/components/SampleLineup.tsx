import { useEffect, useRef, useState } from "react";
import { INTERESTS, sampleLineup, type Interest } from "../lib/sample-lineup.ts";
import { keyDate, scoreLabel, shortDates, typeAndPlace } from "../lib/ticket.ts";
import { useFlip } from "../lib/use-flip.ts";
import type { UserEventStatus } from "../shared/api.ts";
import { ScoreNumeral, StatusActions } from "./EventCard.tsx";
import { CheckIcon } from "./icons.tsx";
import { ScoreBars } from "./ScoreBars.tsx";
import { buttonBase, inkLook } from "./ui.tsx";

/**
 * The landing's live lineup, in the app's own parts: press an interest and the same five events
 * are scored again and change places; press an event to read why it got its score.
 */
export function SampleLineup() {
  const [picks, setPicks] = useState<Interest[]>(["Robotics", "AI"]);
  const [chosen, setChosen] = useState<number | null>(null);
  const [statuses, setStatuses] = useState<ReadonlyMap<number, UserEventStatus | null>>(new Map());
  const events = sampleLineup(picks)
    .map((event) => ({ ...event, status: statuses.get(event.id) ?? null }))
    .filter((event) => event.status !== "dismissed");
  // The best match is open until another one is pressed.
  const open = events.find((event) => event.id === chosen) ?? events[0];
  const list = useFlip<HTMLOListElement>(events.map((event) => event.id).join(","));

  // Dismiss moves on to the next event: keep keyboard focus in the panel (or on its way back).
  const root = useRef<HTMLDivElement>(null);
  const moveFocus = useRef(false);
  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    root.current?.querySelector<HTMLElement>('[aria-label="Dismiss"], [data-restore]')?.focus();
  }, [statuses]);

  const toggle = (interest: Interest) => {
    setChosen(null);
    setPicks((current) => {
      if (!current.includes(interest)) return [...current, interest];
      // Something has to be picked, or there is nothing to score for.
      return current.length === 1 ? current : current.filter((pick) => pick !== interest);
    });
  };

  const key = open === undefined ? null : keyDate(open);
  return (
    <div
      ref={root}
      data-testid="sample-lineup"
      className="overflow-hidden rounded-card bg-surface text-left shadow-window sm:rounded-[1.25rem]"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 border-b border-rule bg-surface-2/60 px-4 py-2 sm:px-6">
        <p className="font-semibold">
          Your lineup <span className="font-normal text-dim">· sample events</span>
        </p>
        <div
          role="group"
          aria-label="Score the sample events for"
          className="-mx-1 flex items-center gap-1 max-sm:w-full"
        >
          <span className="px-1 text-dim max-sm:hidden">I'm into</span>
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
                className={`min-h-11 rounded-control px-3 font-medium transition-[background-color,color,scale] duration-150 active:scale-97 max-sm:flex-1 max-sm:px-1 sm:min-h-9 ${
                  on
                    ? "bg-surface font-semibold text-fg shadow-control ring-1 ring-fg/15"
                    : "text-dim hover:bg-fg/6 hover:text-fg"
                }`}
              >
                <span className="inline-flex items-center justify-center gap-1.5">
                  {on && <CheckIcon className="size-4 text-accent-text max-sm:hidden" />}
                  {interest}
                </span>
              </button>
            );
          })}
        </div>
      </div>
      {open === undefined ? (
        <div className="flex min-h-72 flex-col items-center justify-center gap-4 p-6 text-center">
          <p className="type-display text-display-lg">That's all five dismissed.</p>
          <button
            type="button"
            data-restore
            onClick={() => {
              moveFocus.current = true;
              setStatuses(new Map());
            }}
            className={`${buttonBase} ${inkLook}`}
          >
            Bring them back
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
          <ol ref={list} className="divide-y divide-rule max-lg:border-b max-lg:border-rule">
            {events.map((event) => {
              const { type, where } = typeAndPlace(event);
              const current = event.id === open.id;
              return (
                <li key={event.id} data-flip-id={event.id} className="bg-surface">
                  <button
                    type="button"
                    aria-pressed={current}
                    onClick={() => {
                      setChosen(event.id);
                    }}
                    className={`grid min-h-[4.5rem] w-full grid-cols-[2.25rem_minmax(0,1fr)_auto] items-center gap-x-4 px-4 py-2.5 text-left transition-colors duration-150 focus-visible:-outline-offset-2 sm:px-6 ${
                      current ? "bg-surface-2" : "hover:bg-surface-2/60"
                    }`}
                  >
                    <span role="img" aria-label={scoreLabel(event)} className="text-center">
                      <ScoreNumeral event={event} className="text-[2rem]" />
                    </span>
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate font-semibold tracking-tight">{event.title}</span>
                      <span className="truncate text-dim">
                        {type}
                        {where}
                      </span>
                    </span>
                    <span className="type-data text-dim max-sm:hidden">{shortDates(event)}</span>
                  </button>
                </li>
              );
            })}
          </ol>
          <div
            data-testid="sample-details"
            className="flex flex-col gap-5 bg-surface-2/60 p-4 sm:p-6 lg:border-l lg:border-rule"
          >
            <div key={open.id} className="flex animate-rise flex-col gap-2">
              <h2 className="type-display text-display-lg">{open.title}</h2>
              {key !== null && (
                <p className="font-semibold">
                  {key.label} {key.day} {key.month}
                </p>
              )}
              <p className="text-fg-soft">{open.reason}</p>
            </div>
            {open.scoreParts !== null && <ScoreBars parts={open.scoreParts} />}
            <div className="-mx-2 mt-auto border-t border-rule pt-2">
              <StatusActions
                event={open}
                showLabels
                onStatus={(event, status) => {
                  setStatuses((current) => new Map(current).set(event.id, status));
                }}
                onDismiss={() => {
                  moveFocus.current = true;
                  setStatuses((current) => new Map(current).set(open.id, "dismissed"));
                }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
