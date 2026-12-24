import type { ReactNode } from "react";
import { eventFacts } from "../lib/facts.ts";
import {
  ACCESS_LABEL,
  closingBadgeLabel,
  keyDate,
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
import { ScoreMark } from "./ScoreMark.tsx";

type StatusHandler = (event: FeedEvent, status: UserEventStatus | null) => void;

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

function TypeAndPlace({ event, prize = null }: { event: FeedEvent; prize?: string | null }) {
  const { type, where } = typeAndPlace(event);
  return (
    <span>
      {type}
      {where}
      {prize !== null && <span className="text-fg">, {prize} prize</span>}
    </span>
  );
}

/** Facts that change what you can do: sold out, added by you, not eligible, closing soon. */
function Notices({ event, closing }: { event: FeedEvent; closing: string | null }) {
  const ineligible = event.scoreSource === "llm" && event.scoreParts?.eligible === false;
  if (!event.registration && !event.addedByMe && !ineligible && closing === null) return null;
  return (
    <span className="flex flex-wrap gap-x-4 font-semibold" data-fly-part>
      {closing !== null && <span data-testid="closing-soon">{closing}</span>}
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
    <p className={`text-pretty text-fg-soft ${className}`} data-testid="reason">
      <span className="sr-only">Why it fits you: </span>
      {finishReason(event.reason)}
    </p>
  );
}

/** Opens the details; stretched over the whole row. */
function OpenTitle({
  event,
  onOpen,
  className = "",
}: Pick<EventRowProps, "event" | "onOpen"> & { className?: string }) {
  return (
    <button
      type="button"
      onClick={() => {
        onOpen(event);
      }}
      aria-haspopup="dialog"
      className="event-open max-w-full wrap-anywhere text-left after:absolute after:inset-0"
    >
      {/* A clamp only counts lines inside the button, not around it. */}
      <span className={className}>{event.title}</span>
    </button>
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

export interface EventRowProps {
  event: FeedEvent;
  onStatus: StatusHandler;
  onOpen: (event: FeedEvent) => void;
}

/** What stands between you and going, when no deadline says so already. */
const accessNote = (event: FeedEvent) =>
  event.accessType !== null && event.accessType !== "open" && event.applyDeadline === null
    ? ACCESS_LABEL[event.accessType]
    : null;

/** When it is or closes, with who else is going; the second line qualifies the first. */
function When({ event }: { event: FeedEvent }) {
  const dates = shortDates(event);
  const access = accessNote(event);
  return (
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
  );
}

/** One fact under its name. */
function Fact({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-dim">{name}</dt>
      <dd className="type-data whitespace-nowrap font-semibold">{children}</dd>
    </div>
  );
}

/** What decides whether you can go: the deadline, the dates, the prize, the access or the length. */
function Facts({ event }: { event: FeedEvent }) {
  const key = keyDate(event);
  const dates = shortDates(event);
  const { prize, hours } = eventFacts(event);
  const access = accessNote(event);
  return (
    <dl className="flex flex-wrap gap-x-7 gap-y-2">
      {key === null ? (
        <Fact name="Dates">To be announced</Fact>
      ) : (
        <Fact name={key.label}>
          <span aria-hidden="true">{`${key.day} ${key.month}`}</span>
          <span className="sr-only">{key.full}</span>
        </Fact>
      )}
      {event.applyDeadline !== null && dates !== null && <Fact name="Runs">{dates}</Fact>}
      {prize !== null && <Fact name="Prize">{prize}</Fact>}
      {access !== null ? (
        <Fact name="Access">{access}</Fact>
      ) : prize === null && hours !== null ? (
        <Fact name="Length">{hours === 1 ? "1 hour" : `${String(hours)} hours`}</Fact>
      ) : null}
    </dl>
  );
}

/** One of the top matches. The three share one size: the score says which is best. */
export function EventCard({ event, onStatus, onOpen }: EventRowProps) {
  const closing = closingBadgeLabel(event.applyDeadline, event.timezone);
  return (
    <li
      className="event-item flex min-w-0 rounded-card bg-surface shadow-card transition-shadow duration-200 hover:shadow-card-hover"
      {...itemProps(event)}
    >
      <article
        className="relative flex w-full flex-col p-5 sm:p-6"
        aria-labelledby={`event-${String(event.id)}`}
      >
        <div className="flex items-start justify-between gap-2">
          <ScoreMark event={event} size="lg" />
          <div className="-mr-2.5 -mt-2" data-fly-part>
            <StatusActions
              event={event}
              onStatus={onStatus}
              onDismiss={() => {
                onStatus(event, "dismissed");
              }}
            />
          </div>
        </div>
        <div className="flex flex-1 flex-col gap-1 pt-5">
          <p className="flex justify-between gap-3 text-dim" data-fly-part>
            <TypeAndPlace event={event} />
            <GoingCount event={event} />
          </p>
          <h2
            id={`event-${String(event.id)}`}
            className="text-pretty break-words text-xl font-semibold leading-snug tracking-tight"
            data-fly-part
          >
            <OpenTitle event={event} onOpen={onOpen} className="line-clamp-3" />
          </h2>
          <Notices event={event} closing={closing} />
          <div data-fly-part>
            <Reason event={event} className="line-clamp-3" />
          </div>
          <div className="mt-auto pt-5" data-fly-part>
            <Facts event={event} />
          </div>
        </div>
      </article>
    </li>
  );
}

/** Everything after the top matches: the same parts on one line, under a rule. */
export function EventRow({ event, onStatus, onOpen }: EventRowProps) {
  const closing = closingBadgeLabel(event.applyDeadline, event.timezone);
  return (
    <li className="event-item min-w-0" {...itemProps(event)}>
      <article
        className="relative grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 py-5 sm:gap-x-8 sm:py-6 lg:grid-cols-[auto_minmax(0,1fr)_auto]"
        aria-labelledby={`event-${String(event.id)}`}
      >
        <ScoreMark event={event} />
        <div className="flex min-w-0 flex-col gap-0.5">
          <p className="text-dim" data-fly-part>
            <TypeAndPlace event={event} prize={eventFacts(event).prize} />
          </p>
          <h2
            id={`event-${String(event.id)}`}
            className="text-pretty break-words text-lg font-semibold leading-snug tracking-tight"
            data-fly-part
          >
            <OpenTitle event={event} onOpen={onOpen} />
          </h2>
          <Notices event={event} closing={closing} />
          <div data-fly-part>
            <Reason event={event} className="line-clamp-3 max-w-[68ch] sm:line-clamp-2" />
          </div>
        </div>
        <div
          className="flex flex-wrap items-center justify-between gap-x-6 max-lg:pt-1 max-sm:col-span-2 sm:max-lg:col-start-2 lg:flex-nowrap lg:pl-4"
          data-fly-part
        >
          <div className="lg:w-40">
            <When event={event} />
          </div>
          {/* The icons sit in from their buttons' edges; Restore and Remove have words, so they don't. */}
          <div className={event.status === "dismissed" ? "ml-auto" : "-mr-2 ml-auto"}>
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
    <li aria-hidden="true" className="flex flex-col gap-3 rounded-card p-5 shadow-card sm:p-6">
      <div className="skeleton mb-6 h-14 w-24 rounded-control" />
      <div className="skeleton h-4 w-1/3 rounded-pill" />
      <div className="skeleton h-6 w-4/5 rounded-pill" />
      <div className="skeleton mb-8 h-4 w-2/3 rounded-pill" />
    </li>
  );
}
