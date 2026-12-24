import { useEffect, useRef, useState, type ReactNode } from "react";
import { lineOf } from "../lib/lines.ts";
import { reducedMotion } from "../lib/poster.ts";
import { SCORE_PARTS } from "../lib/score-parts.ts";
import {
  ACCESS_LABEL,
  billing,
  closingBadgeLabel,
  keyDate,
  shortDates,
  typeAndPlace,
} from "../lib/ticket.ts";
import {
  registrationLabels,
  type FeedEvent,
  type ScoreParts,
  type UserEventStatus,
} from "../shared/api.ts";
import { finishReason } from "../shared/reason.ts";
import {
  BookmarkIcon,
  DismissIcon,
  GoingIcon,
  PeopleIcon,
  RestoreIcon,
  TrashIcon,
} from "./icons.tsx";

type StatusHandler = (event: FeedEvent, status: UserEventStatus | null) => void;

/** The score numeral. Its size and colour come from where it is printed. */
export function ScoreNumeral({ event, className = "" }: { event: FeedEvent; className?: string }) {
  const display = billing(event) === "pencilled" ? "–" : event.score;
  return (
    /* Keyed, so a new score replays the arrival (it rolls up one step, like a blind). */
    <span className="block overflow-hidden">
      <span
        key={`${event.scoreSource}-${String(display)}`}
        className={`type-display block animate-settle leading-numeral tabular-nums ${className}`}
        data-testid="score"
      >
        {display}
      </span>
    </span>
  );
}

const scoreLabel = (event: FeedEvent) =>
  billing(event) === "pencilled" ? "AI score pending" : `Score ${String(event.score)} out of 10`;

/** The score as ten punches, grouped by question (3 + 3 + 2 + 2): filled for each point earned. */
export function PunchStrip({ parts, className = "" }: { parts: ScoreParts; className?: string }) {
  const label = SCORE_PARTS.map(
    (part) => `${part.label} ${String(parts[part.key])} of ${String(part.max)}`,
  ).join(", ");
  return (
    <span role="img" aria-label={label} title={label} className={`flex gap-2 ${className}`}>
      {SCORE_PARTS.map((part) => (
        <span key={part.key} className="flex gap-[3px]" style={{ flex: part.max }}>
          {Array.from({ length: part.max }, (_, index) => (
            <span
              key={index}
              className={`h-2.5 flex-1 ${index < parts[part.key] ? "bg-current" : "bg-current/20"}`}
            />
          ))}
        </span>
      ))}
    </span>
  );
}

function StatusButton({
  label,
  pressed,
  onClick,
  children,
  danger = false,
  showLabel = false,
  ariaLabel,
}: {
  label: string;
  pressed?: boolean;
  onClick: () => void;
  children: ReactNode;
  danger?: boolean;
  showLabel?: boolean;
  ariaLabel?: string;
}) {
  const tone =
    pressed === true
      ? "bg-ink text-accent"
      : danger
        ? "text-ink-danger hover:bg-ink-danger hover:text-paper"
        : "text-ink hover:bg-ink hover:text-paper";
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={pressed}
      aria-label={ariaLabel ?? label}
      title={label}
      className={`relative z-10 inline-flex min-h-11 min-w-11 items-center justify-center gap-2 font-semibold transition-[color,background-color,scale] duration-150 ease-out active:scale-95 ${showLabel ? "px-3" : ""} ${tone}`}
    >
      {children}
      {showLabel && <span>{label}</span>}
    </button>
  );
}

/** Save, Going and Dismiss; or, once dismissed, Restore and Remove. */
function StatusActions({
  event,
  onStatus,
  onDismiss,
  showLabels = false,
}: {
  event: FeedEvent;
  onStatus: StatusHandler;
  onDismiss: () => void;
  showLabels?: boolean;
}) {
  const toggle = (status: UserEventStatus) => {
    onStatus(event, event.status === status ? null : status);
  };
  return (
    <div
      className="-ml-2.5 flex shrink-0 items-center"
      role="group"
      aria-label={`Actions for ${event.title}`}
    >
      {event.status === "dismissed" ? (
        <>
          <StatusButton
            label="Restore"
            showLabel
            onClick={() => {
              onStatus(event, null);
            }}
          >
            <RestoreIcon />
          </StatusButton>
          <StatusButton
            label="Remove"
            ariaLabel="Remove permanently"
            showLabel
            danger
            onClick={() => {
              onStatus(event, "hidden");
            }}
          >
            <TrashIcon />
          </StatusButton>
        </>
      ) : (
        <>
          <StatusButton
            label={event.status === "saved" ? "Saved" : "Save"}
            showLabel={showLabels}
            pressed={event.status === "saved"}
            onClick={() => {
              toggle("saved");
            }}
          >
            <BookmarkIcon filled={event.status === "saved"} />
          </StatusButton>
          <StatusButton
            label="Going"
            showLabel={showLabels}
            pressed={event.status === "going"}
            onClick={() => {
              toggle("going");
            }}
          >
            <GoingIcon filled={event.status === "going"} />
          </StatusButton>
          <StatusButton label="Dismiss" showLabel={showLabels} onClick={onDismiss}>
            <DismissIcon />
          </StatusButton>
        </>
      )}
    </div>
  );
}

const TEAR_MS = 300;

/** Dismissing tears the stub off first, then reports it. Reduced motion skips the tear. */
function useTearOff(event: FeedEvent, onStatus: StatusHandler) {
  const [torn, setTorn] = useState(false);
  const timer = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    [],
  );
  const dismiss = () => {
    if (timer.current !== null) return;
    if (reducedMotion()) {
      onStatus(event, "dismissed");
      return;
    }
    setTorn(true);
    timer.current = window.setTimeout(() => {
      timer.current = null;
      setTorn(false);
      onStatus(event, "dismissed");
    }, TEAR_MS);
  };
  return { torn, dismiss };
}

function TypeAndPlace({ event }: { event: FeedEvent }) {
  const { type, where } = typeAndPlace(event);
  return (
    <span>
      <span
        aria-hidden="true"
        className={`mr-2 inline-block h-[0.7em] w-1.5 ${lineOf(event.type).dot}`}
      />
      <span className="font-bold">{type}</span>
      {where}
    </span>
  );
}

/** Facts that change what you can do: sold out, added by you, not eligible, closing soon. */
function Notices({ event, closing }: { event: FeedEvent; closing: string | null }) {
  const ineligible = event.scoreSource === "llm" && event.scoreParts?.eligible === false;
  if (!event.registration && !event.addedByMe && !ineligible && closing === null) return null;
  return (
    <span className="flex flex-wrap gap-1.5 font-semibold" data-fly-part>
      {closing !== null && (
        <span className="bg-ink px-2 text-paper" data-testid="closing-soon">
          {closing}
        </span>
      )}
      {event.registration && (
        <span className="bg-ink px-2 text-paper">{registrationLabels[event.registration]}</span>
      )}
      {event.addedByMe && <span className="bg-ink/10 px-2">Added by you</span>}
      {ineligible && <span className="bg-ink-danger px-2 text-paper">Not eligible</span>}
    </span>
  );
}

function GoingCount({ event }: { event: FeedEvent }) {
  if (event.goingCount === 0) return null;
  return (
    <span
      className="type-data inline-flex items-center gap-1 font-semibold"
      title={`${String(event.goingCount)} going`}
      data-testid="going-count"
    >
      <PeopleIcon className="size-4" />
      <span>{event.goingCount}</span>
      <span className="sr-only">going</span>
    </span>
  );
}

function Reason({ event, className = "" }: { event: FeedEvent; className?: string }) {
  if (event.scoreSource === "quick") return <p className={className}>AI score pending</p>;
  if (event.reason === null) return null;
  return (
    <p className={className} data-testid="reason">
      <span className="sr-only">Why it fits you: </span>
      {finishReason(event.reason)}
    </p>
  );
}

/** Opens the details; stretched over the whole ticket or row. */
function OpenTitle({ event, onOpen }: Pick<EventCardProps, "event" | "onOpen">) {
  if (onOpen === undefined) return event.title;
  return (
    <button
      type="button"
      onClick={() => {
        onOpen(event);
      }}
      aria-haspopup="dialog"
      className="ticket-open text-left after:absolute after:inset-0"
    >
      {event.title}
    </button>
  );
}

const itemProps = (event: FeedEvent) => ({
  "data-testid": "event-card",
  "data-event-id": event.id,
  "data-recommendation": !event.addedByMe && event.scoreSource === "llm" ? "" : undefined,
  "data-flip-id": event.id,
  "data-ticket": "",
});

export interface EventCardProps {
  event: FeedEvent;
  onStatus: StatusHandler;
  /** Left out where there are no details to open (the landing's samples). */
  onOpen?: (event: FeedEvent) => void;
  /** Printed on an amber field, where an amber stub would disappear: the stub goes ink. */
  onAmber?: boolean;
  /** The best match, printed large. */
  lead?: boolean;
  /** Grid placement from the list. */
  className?: string;
}

/**
 * A top pick as a perforated ticket: the body says what it is, why it fits and by when; the stub
 * carries the score. An 8+ prints in amber. Dismissing tears the stub off.
 */
export function EventCard({
  event,
  onStatus,
  onOpen,
  lead = false,
  onAmber = false,
  className = "",
}: EventCardProps) {
  const bill = billing(event);
  const { torn, dismiss } = useTearOff(event, onStatus);
  const closing = closingBadgeLabel(event.applyDeadline, event.timezone);
  const dates = shortDates(event);
  const key = keyDate(event);
  const parts = event.scoreSource === "llm" ? event.scoreParts : null;
  const top = bill === "headliner";
  const body = lead && top ? "bg-accent" : "bg-paper";
  const stub = top
    ? lead || onAmber
      ? "bg-ink text-accent"
      : "bg-accent text-ink"
    : "bg-paper text-ink";
  return (
    <li className={`ticket-shell flex min-w-0 ${className}`} {...itemProps(event)}>
      <article
        className={`ticket flex w-full text-ink ${lead ? "ticket-lead" : onAmber ? "ticket-poster" : ""} ${torn ? "ticket-torn" : ""}`}
        aria-labelledby={`ticket-${String(event.id)}`}
      >
        <div
          className={`ticket-body flex min-w-0 flex-1 flex-col gap-3 p-4 sm:p-5 ${lead ? "lg:gap-5 lg:p-8" : ""} ${body}`}
        >
          <p className="flex flex-wrap items-baseline justify-between gap-x-3" data-fly-part>
            <TypeAndPlace event={event} />
            <GoingCount event={event} />
          </p>
          <h2
            id={`ticket-${String(event.id)}`}
            className={`type-display break-words ${lead ? "text-display-lg sm:text-display-xl lg:text-display-2xl" : onAmber ? "text-display-lg lg:text-display-xl" : "text-title sm:text-[2rem]"}`}
          >
            <OpenTitle event={event} {...(onOpen === undefined ? {} : { onOpen })} />
          </h2>
          <Notices event={event} closing={closing} />
          <div data-fly-part>
            <Reason
              event={event}
              className={
                lead ? "max-w-[46ch] text-lg lg:text-xl" : onAmber ? "text-lg lg:text-xl" : ""
              }
            />
          </div>
          {/* The four questions are on the lead (and in every event's details). */}
          {parts !== null && (lead || onAmber) && (
            <PunchStrip parts={parts} className="mt-auto max-w-72" />
          )}
          <div
            className={`flex flex-wrap items-center justify-between gap-x-4 ${lead || onAmber ? "" : "mt-auto"}`}
            data-fly-part
          >
            <p className="type-data flex flex-wrap gap-x-4 font-bold">
              {key?.label === "Apply by" ? (
                <span>Apply by {key.full}</span>
              ) : event.accessType !== null && event.accessType !== "open" ? (
                <span>{ACCESS_LABEL[event.accessType]}</span>
              ) : null}
              <span className="font-normal">{dates ?? "Dates to be announced"}</span>
            </p>
            <StatusActions event={event} onStatus={onStatus} onDismiss={dismiss} />
          </div>
        </div>
        <div
          role="img"
          aria-label={scoreLabel(event)}
          className={`ticket-stub pointer-events-none flex flex-col items-center justify-center ${stub}`}
        >
          <ScoreNumeral
            event={event}
            className={
              lead
                ? "text-[7rem] lg:text-[13rem]"
                : onAmber
                  ? "text-[6rem] lg:text-[9rem]"
                  : "text-[6rem]"
            }
          />
          {(event.status === "saved" || event.status === "going") && (
            <span
              aria-hidden="true"
              className="ticket-stamp type-display absolute bottom-5 px-1.5 py-1 text-[1.5rem] leading-none"
            >
              {event.status === "saved" ? "Saved" : "Going"}
            </span>
          )}
        </div>
      </article>
    </li>
  );
}

/** The date sheet: the month on an ink band, the day below, like a tear-off calendar. */
function DateSheet({ event }: { event: FeedEvent }) {
  const key = keyDate(event);
  if (key === null) return <span>Dates to be announced</span>;
  return (
    <span className="flex items-center gap-3">
      <span aria-hidden="true" className="flex w-12 shrink-0 flex-col bg-ink/8 text-center">
        <span className="bg-ink text-sm font-bold leading-5 text-paper">{key.month}</span>
        <span className="type-display py-1.5 text-[1.75rem] leading-none tabular-nums">
          {key.day}
        </span>
      </span>
      <span aria-hidden="true">{key.label}</span>
      <span className="sr-only">
        {key.label} {key.full}
      </span>
    </span>
  );
}

/** Everything after the top picks: one line per event, so a screen holds many. */
export function EventRow({ event, onStatus, onOpen }: EventCardProps) {
  const bill = billing(event);
  const key = keyDate(event);
  const closing = closingBadgeLabel(event.applyDeadline, event.timezone);
  const dismiss = () => {
    onStatus(event, "dismissed");
  };
  return (
    <li className="event-row flex min-w-0" {...itemProps(event)}>
      <article
        className="relative flex w-full bg-paper text-ink transition-colors duration-150"
        aria-labelledby={`ticket-${String(event.id)}`}
      >
        <div
          role="img"
          aria-label={scoreLabel(event)}
          className={`grid w-14 shrink-0 place-items-center sm:w-20 ${bill === "headliner" ? "bg-accent" : "bg-ink/8"}`}
        >
          <ScoreNumeral event={event} className="text-[2.75rem] sm:text-[3.5rem]" />
        </div>
        <div className="grid min-w-0 flex-1 items-center gap-x-6 gap-y-1.5 px-4 py-3 sm:grid-cols-[1fr_auto] lg:grid-cols-[minmax(0,5fr)_minmax(0,5fr)_8.5rem_auto]">
          <div className="flex min-w-0 flex-col gap-1">
            <h2 id={`ticket-${String(event.id)}`} className="type-display break-words text-title">
              <OpenTitle event={event} {...(onOpen === undefined ? {} : { onOpen })} />
            </h2>
            <p className="flex flex-wrap items-baseline gap-x-3" data-fly-part>
              <TypeAndPlace event={event} />
              <GoingCount event={event} />
            </p>
            <Notices event={event} closing={closing} />
          </div>
          <Reason
            event={event}
            className="max-sm:hidden sm:col-span-2 sm:row-start-2 lg:col-span-1 lg:col-start-2 lg:row-start-1"
          />
          <div className="max-lg:hidden" data-fly-part>
            <DateSheet event={event} />
          </div>
          <div className="flex items-center justify-between gap-3 lg:justify-end" data-fly-part>
            <span className="type-data font-bold lg:hidden">
              {key === null ? "Dates to be announced" : `${key.label} ${key.full}`}
            </span>
            <StatusActions event={event} onStatus={onStatus} onDismiss={dismiss} />
          </div>
        </div>
      </article>
    </li>
  );
}

/** Placeholders in the shape of what is coming: the lead ticket and two beside it. */
export function EventCardSkeleton({ className = "" }: { className?: string }) {
  return (
    <li aria-hidden="true" className={`flex min-w-0 ${className}`}>
      <div className="ticket flex min-h-64 w-full">
        <div className="ticket-body flex flex-1 flex-col gap-4 bg-paper p-5">
          <div className="skeleton h-4 w-1/3" />
          <div className="skeleton h-9 w-4/5" />
          <div className="skeleton h-4 w-2/3" />
          <div className="skeleton mt-auto h-2.5 w-1/2" />
        </div>
        <div className="ticket-stub bg-paper" />
      </div>
    </li>
  );
}
