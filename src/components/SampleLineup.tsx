import { useEffect, useRef, useState } from "react";
import { INTERESTS, sampleLineup, type Interest } from "../lib/sample-lineup.ts";
import { keyDate, shortDates, typeAndPlace } from "../lib/ticket.ts";
import { useFlip } from "../lib/use-flip.ts";
import type { UserEventStatus } from "../shared/api.ts";
import { StatusActions } from "./EventCard.tsx";
import { ScoreBars } from "./ScoreBars.tsx";
import { ScoreLine } from "./ScoreLine.tsx";
import { buttonBase, inkLook } from "./ui.tsx";

/**
 * The landing's live lineup, drawn as the app draws it: press an interest and the same five
 * events are scored again, their lines run out or shrink, and they change places. Press an event
 * to read why its line is that long.
 */
export function SampleLineup() {
  const [picks, setPicks] = useState<Interest[]>(["Robotics", "AI"]);
  const [open, setOpen] = useState<number | null>(null);
  const [statuses, setStatuses] = useState<ReadonlyMap<number, UserEventStatus | null>>(new Map());
  const events = sampleLineup(picks)
    .map((event) => ({ ...event, status: statuses.get(event.id) ?? null }))
    .filter((event) => event.status !== "dismissed");
  // Opening a row moves the ones below it, so it is part of what the list slides on.
  const list = useFlip<HTMLOListElement>(
    `${String(open)}:${events.map((event) => event.id).join(",")}`,
  );

  // Dismiss opens the event that takes its place: keep keyboard focus there (or on the way back).
  const root = useRef<HTMLDivElement>(null);
  const moveFocus = useRef(false);
  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    root.current?.querySelector<HTMLElement>('[aria-label="Dismiss"], [data-restore]')?.focus();
  }, [statuses]);

  const toggle = (interest: Interest) => {
    setPicks((current) => {
      if (!current.includes(interest)) return [...current, interest];
      // Something has to be picked, or there is nothing to score for.
      return current.length === 1 ? current : current.filter((pick) => pick !== interest);
    });
  };

  const dismiss = (id: number) => {
    const index = events.findIndex((event) => event.id === id);
    const next = events[index + 1] ?? events[index - 1];
    moveFocus.current = true;
    setOpen(next?.id ?? null);
    setStatuses((current) => new Map(current).set(id, "dismissed"));
  };

  return (
    <div ref={root} data-testid="sample-lineup">
      <div className="flex flex-wrap items-center justify-between gap-x-8 border-t border-rule pt-1.5">
        <div
          role="group"
          aria-label="Score the sample events for"
          className="flex items-center gap-x-5 max-[23.5rem]:gap-x-3.5 sm:gap-x-6"
        >
          <span className="text-dim max-sm:hidden">I'm into</span>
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
                className={`relative min-h-11 transition-colors duration-150 ${
                  on ? "font-semibold text-fg" : "text-dim hover:text-fg"
                }`}
              >
                {interest}
                <span
                  aria-hidden="true"
                  className={`absolute inset-x-0 bottom-1.5 h-1 origin-left bg-part-there transition-transform duration-250 ease-out ${on ? "" : "scale-x-0"}`}
                />
              </button>
            );
          })}
        </div>
        <p className="text-dim max-sm:pb-1">Sample events. Press one to see why.</p>
      </div>
      {events.length === 0 ? (
        <div className="flex min-h-72 flex-col items-start justify-center gap-4">
          <p className="type-display text-display-lg">That's all five dismissed.</p>
          <button
            type="button"
            data-restore
            onClick={() => {
              moveFocus.current = true;
              const first = sampleLineup(picks)[0];
              setOpen(first?.id ?? null);
              setStatuses(new Map());
            }}
            className={`${buttonBase} ${inkLook}`}
          >
            Bring them back
          </button>
        </div>
      ) : (
        <ol ref={list}>
          {events.map((event) => {
            const { type, where } = typeAndPlace(event);
            const key = keyDate(event);
            const isOpen = event.id === open;
            const panelId = `sample${String(event.id)}`;
            return (
              <li key={event.id} data-flip-id={event.id} className="event-item bg-ground">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={panelId}
                  onClick={() => {
                    setOpen(isOpen ? null : event.id);
                  }}
                  className="block w-full pt-2.5 text-left"
                >
                  <span className="flex items-baseline gap-x-3">
                    <span
                      className={`text-lg font-semibold tracking-tight ${isOpen ? "" : "truncate"}`}
                    >
                      {event.title}
                    </span>
                    <span className="shrink-0 text-dim max-sm:hidden">
                      {type}
                      {where}
                    </span>
                    <span className="type-data ml-auto shrink-0 text-dim">{shortDates(event)}</span>
                  </span>
                  <ScoreLine event={event} />
                </button>
                <div id={panelId} hidden={!isOpen}>
                  {isOpen && (
                    <div
                      data-testid="sample-details"
                      className="grid animate-rise gap-x-14 gap-y-4 pb-5 pt-2 md:grid-cols-2"
                    >
                      <div className="flex flex-col items-start gap-2">
                        <p className="text-dim sm:hidden">
                          {type}
                          {where}
                        </p>
                        <p className="text-lg text-fg-soft">{event.reason}</p>
                        {key !== null && (
                          <p className="font-semibold">
                            {key.label} {key.day} {key.month}
                          </p>
                        )}
                        <div className="-ml-3">
                          <StatusActions
                            event={event}
                            showLabels
                            onStatus={(target, status) => {
                              setStatuses((current) => new Map(current).set(target.id, status));
                            }}
                            onDismiss={() => {
                              dismiss(event.id);
                            }}
                          />
                        </div>
                      </div>
                      {event.scoreParts !== null && <ScoreBars parts={event.scoreParts} />}
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
