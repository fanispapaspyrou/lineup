import type { ReactNode } from "react";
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
import { ScoreLine } from "./ScoreLine.tsx";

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
        <span className="text-hot" data-testid="closing-soon">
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
    <p className={`text-pretty text-fg-soft ${className}`} data-testid="reason">
      <span className="sr-only">Why it fits you: </span>
      {finishReason(event.reason)}
    </p>
  );
}

/** Opens the details; stretched over the whole row. */
function OpenTitle({ event, onOpen }: Pick<EventRowProps, "event" | "onOpen">) {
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

/** One event: what it is and why it fits, standing on its score line. Every event is drawn alike. */
export function EventRow({ event, onStatus, onOpen }: EventRowProps) {
  const closing = closingBadgeLabel(event.applyDeadline, event.timezone);
  const dates = shortDates(event);
  const access =
    event.accessType !== null && event.accessType !== "open" && event.applyDeadline === null
      ? ACCESS_LABEL[event.accessType]
      : null;
  return (
    <li className="event-item min-w-0 rounded-control" {...itemProps(event)}>
      <article
        className="relative flex flex-col pt-4 sm:pt-5"
        aria-labelledby={`event-${String(event.id)}`}
      >
        <div className="grid gap-x-10 lg:grid-cols-[minmax(0,1fr)_auto]">
          <div className="flex min-w-0 flex-col gap-1">
            <div className="flex flex-wrap items-baseline gap-x-3">
              <h2
                id={`event-${String(event.id)}`}
                className="text-pretty break-words text-lg font-semibold leading-snug tracking-tight"
              >
                <OpenTitle event={event} onOpen={onOpen} />
              </h2>
              <p className="text-dim" data-fly-part>
                <TypeAndPlace event={event} />
              </p>
            </div>
            <div className="flex flex-col" data-fly-part>
              <Notices event={event} closing={closing} />
              <Reason event={event} className="line-clamp-3 max-w-[72ch] sm:line-clamp-2" />
            </div>
          </div>
          <div
            className="flex flex-wrap items-center justify-between gap-x-6 max-lg:pt-1 lg:flex-nowrap lg:justify-end"
            data-fly-part
          >
            <p className="flex flex-col sm:max-lg:flex-row sm:max-lg:gap-x-3 lg:items-end">
              <span className="flex items-center gap-3">
                <GoingCount event={event} />
                <KeyDate event={event} />
              </span>
              {event.applyDeadline !== null && dates !== null ? (
                <span className="type-data text-dim">{dates}</span>
              ) : access !== null ? (
                <span className="text-dim">{access}</span>
              ) : null}
            </p>
            <div className="max-lg:-mr-2">
              <StatusActions
                event={event}
                onStatus={onStatus}
                onDismiss={() => {
                  onStatus(event, "dismissed");
                }}
              />
            </div>
          </div>
        </div>
        {/* Not a fly part: the line draws itself while the title is on its way. */}
        <ScoreLine event={event} />
      </article>
    </li>
  );
}

/** A placeholder in the shape of a row. */
export function EventRowSkeleton({ width }: { width: string }) {
  return (
    <li aria-hidden="true" className="flex flex-col gap-3 pt-5">
      <div className="skeleton h-5 w-2/5" />
      <div className="skeleton h-4 w-3/5" />
      <div className="score-line">
        <div className="skeleton h-[7px]" style={{ width }} />
      </div>
    </li>
  );
}
