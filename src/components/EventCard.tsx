import type { ReactNode } from "react";
import {
  ACCESS_LABEL,
  billing,
  closingBadgeLabel,
  keyDate,
  scoreLabel,
  shortDates,
  typeAndPlace,
} from "../lib/ticket.ts";
import { registrationLabels, type FeedEvent, type UserEventStatus } from "../shared/api.ts";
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

/** The score numeral: ember from 8 up, ink below, a dash while the AI score is pending. */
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
      ? "bg-ink text-paper"
      : danger
        ? "text-danger hover:bg-danger/8"
        : "text-dim hover:bg-fg/6 hover:text-fg";
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={pressed}
      aria-label={ariaLabel ?? label}
      title={label}
      className={`relative z-10 inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-control font-medium transition-[color,background-color,scale] duration-150 ease-out active:scale-95 ${showLabel ? "px-3 max-[22rem]:px-2" : ""} ${tone}`}
    >
      {children}
      {showLabel && <span>{label}</span>}
    </button>
  );
}

/** Save, Going and Dismiss; or, once dismissed, Restore and Remove. */
export function StatusActions({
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
      className="flex shrink-0 items-center gap-0.5"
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

function TypeAndPlace({ event }: { event: FeedEvent }) {
  const { type, where } = typeAndPlace(event);
  return (
    <span>
      {type}
      {where}
    </span>
  );
}

/** Facts that change what you can do: sold out, added by you, not eligible, closing soon. */
function Notices({ event, closing }: { event: FeedEvent; closing: string | null }) {
  const ineligible = event.scoreSource === "llm" && event.scoreParts?.eligible === false;
  if (!event.registration && !event.addedByMe && !ineligible && closing === null) return null;
  return (
    <span className="flex flex-wrap gap-x-4 font-semibold" data-fly-part>
      {closing !== null && (
        <span className="text-accent-text" data-testid="closing-soon">
          {closing}
        </span>
      )}
      {event.registration && <span>{registrationLabels[event.registration]}</span>}
      {event.addedByMe && <span>Added by you</span>}
      {ineligible && <span className="text-danger">Not eligible</span>}
    </span>
  );
}

function GoingCount({ event }: { event: FeedEvent }) {
  if (event.goingCount === 0) return null;
  return (
    <span
      className="type-data inline-flex items-center gap-1"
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
  if (event.scoreSource === "quick")
    return <p className={`text-dim ${className}`}>AI score pending</p>;
  if (event.reason === null) return null;
  return (
    <p className={`text-fg-soft ${className}`} data-testid="reason">
      <span className="sr-only">Why it fits you: </span>
      {finishReason(event.reason)}
    </p>
  );
}

/** Opens the details; stretched over the whole card or row. */
function OpenTitle({ event, onOpen }: Pick<EventCardProps, "event" | "onOpen">) {
  return (
    <button
      type="button"
      onClick={() => {
        onOpen(event);
      }}
      aria-haspopup="dialog"
      className="event-open text-left after:absolute after:inset-0"
    >
      {event.title}
    </button>
  );
}

/** The day that decides what you do next: month over day, like a page of a calendar. */
export function DateTile({ month, day }: { month: string; day: string }) {
  return (
    <span
      aria-hidden="true"
      className="flex w-12 shrink-0 flex-col overflow-hidden rounded-control bg-surface-2 text-center ring-1 ring-inset ring-rule"
    >
      <span className="pt-1.5 text-xs font-semibold leading-none text-dim">{month}</span>
      <span className="pb-1.5 pt-1 text-lg font-semibold leading-none tabular-nums">{day}</span>
    </span>
  );
}

/** "Apply by 31 Oct" or "Starts 20 Nov"; read aloud with the year. */
function KeyDate({ event }: { event: FeedEvent }) {
  const key = keyDate(event);
  return (
    <span className="type-data whitespace-nowrap font-semibold">
      {key === null ? (
        "Dates to be announced"
      ) : (
        <>
          <span aria-hidden="true">{`${key.label} ${key.day} ${key.month}`}</span>
          <span className="sr-only">{`${key.label} ${key.full}`}</span>
        </>
      )}
    </span>
  );
}

const itemProps = (event: FeedEvent) => ({
  "data-testid": "event-card",
  "data-event-id": event.id,
  "data-recommendation": !event.addedByMe && event.scoreSource === "llm" ? "" : undefined,
  "data-flip-id": event.id,
});

export interface EventCardProps {
  event: FeedEvent;
  onStatus: StatusHandler;
  onOpen: (event: FeedEvent) => void;
}

/** One of the top matches. The three share one size: the score says which is best. */
export function EventCard({ event, onStatus, onOpen }: EventCardProps) {
  const closing = closingBadgeLabel(event.applyDeadline, event.timezone);
  const dates = shortDates(event);
  const access =
    event.accessType !== null && event.accessType !== "open" && event.applyDeadline === null
      ? ACCESS_LABEL[event.accessType]
      : null;
  return (
    <li
      className="event-item flex min-w-0 rounded-card bg-surface shadow-control ring-1 ring-fg/10 transition-[box-shadow] duration-200 ease-out hover:shadow-float"
      {...itemProps(event)}
    >
      <article
        className="relative flex w-full flex-col gap-2 p-4 pb-2.5 sm:p-5 sm:pb-3"
        aria-labelledby={`event-${String(event.id)}`}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 flex-col gap-1">
            <p className="flex flex-wrap items-center gap-x-3 text-dim" data-fly-part>
              <TypeAndPlace event={event} />
            </p>
            <h2
              id={`event-${String(event.id)}`}
              className="line-clamp-3 text-pretty break-words font-sans text-lg font-semibold leading-snug tracking-tight"
            >
              <OpenTitle event={event} onOpen={onOpen} />
            </h2>
          </div>
          <div role="img" aria-label={scoreLabel(event)} className="-mt-1 shrink-0">
            <ScoreNumeral event={event} className="text-[2.75rem]" />
          </div>
        </div>
        <Notices event={event} closing={closing} />
        <div data-fly-part>
          <Reason event={event} className="line-clamp-3" />
        </div>
        <div
          className="mt-auto flex flex-wrap items-center justify-between gap-x-3 pt-1"
          data-fly-part
        >
          <p className="flex flex-col">
            <span className="flex items-center gap-3">
              <KeyDate event={event} />
              <GoingCount event={event} />
            </span>
            {event.applyDeadline !== null && dates !== null ? (
              <span className="type-data text-dim">{dates}</span>
            ) : access !== null ? (
              <span className="text-dim">{access}</span>
            ) : null}
          </p>
          <div className="-mr-2">
            <StatusActions
              event={event}
              onStatus={onStatus}
              onDismiss={() => {
                onStatus(event, "dismissed");
              }}
            />
          </div>
        </div>
      </article>
    </li>
  );
}

/** Everything after the top matches: one line per event, in one ruled list. */
export function EventRow({ event, onStatus, onOpen }: EventCardProps) {
  const key = keyDate(event);
  const closing = closingBadgeLabel(event.applyDeadline, event.timezone);
  // With a deadline as the key date, the event's own dates go beside its type.
  const dates = key?.label === "Apply by" ? shortDates(event) : null;
  return (
    <li
      className="event-item event-row flex min-w-0 transition-colors duration-150 hover:bg-surface-2/70"
      {...itemProps(event)}
    >
      <article
        className="relative grid w-full grid-cols-[2.5rem_minmax(0,1fr)] gap-x-3 px-4 py-4 sm:grid-cols-[3rem_minmax(0,1fr)_auto] sm:gap-x-5 sm:px-5 lg:grid-cols-[3rem_minmax(0,1fr)_9rem_auto]"
        aria-labelledby={`event-${String(event.id)}`}
      >
        <div role="img" aria-label={scoreLabel(event)} className="text-center">
          <ScoreNumeral event={event} className="text-[2.25rem]" />
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <h2
            id={`event-${String(event.id)}`}
            className="text-pretty break-words font-sans text-title font-semibold tracking-tight"
          >
            <OpenTitle event={event} onOpen={onOpen} />
          </h2>
          <p className="flex flex-wrap items-center gap-x-3 text-dim" data-fly-part>
            <TypeAndPlace event={event} />
            {dates !== null && <span className="type-data">{dates}</span>}
            <GoingCount event={event} />
          </p>
          <Notices event={event} closing={closing} />
          <Reason event={event} className="line-clamp-3 max-w-[68ch] sm:line-clamp-2" />
        </div>
        <div className="flex items-center justify-end gap-3 max-lg:hidden" data-fly-part>
          {key === null ? (
            <span className="text-right text-dim">Dates to be announced</span>
          ) : (
            <>
              <span className="text-dim">{key.label}</span>
              <span className="sr-only">{key.full}</span>
              <DateTile month={key.month} day={key.day} />
            </>
          )}
        </div>
        <div
          className="flex flex-wrap items-center justify-between gap-x-3 max-sm:col-start-2 max-sm:-mb-2 max-sm:mt-1 sm:flex-col sm:items-end sm:justify-center lg:flex-row lg:items-center"
          data-fly-part
        >
          <span className="lg:hidden">
            <KeyDate event={event} />
          </span>
          <div className="-mr-2">
            <StatusActions
              event={event}
              onStatus={onStatus}
              onDismiss={() => {
                onStatus(event, "dismissed");
              }}
            />
          </div>
        </div>
      </article>
    </li>
  );
}

/** A placeholder in the shape of a top match. */
export function EventCardSkeleton() {
  return (
    <li
      aria-hidden="true"
      className="flex min-h-52 min-w-0 flex-col gap-4 rounded-card bg-surface p-5 ring-1 ring-fg/10"
    >
      <div className="skeleton h-4 w-1/3 rounded-pill" />
      <div className="skeleton h-6 w-4/5 rounded-pill" />
      <div className="skeleton h-4 w-2/3 rounded-pill" />
      <div className="skeleton mt-auto h-4 w-1/2 rounded-pill" />
    </li>
  );
}
