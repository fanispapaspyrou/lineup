import { registrationLabels } from "../shared/api.ts";
import type { ReactNode } from "react";
import { formatDay } from "../lib/format.ts";
import { lineOf } from "../lib/lines.ts";
import {
  ACCESS_LABEL,
  billing,
  closingBadgeLabel,
  shortDates,
  typeAndPlace,
} from "../lib/ticket.ts";
import type { FeedEvent, ScoreParts, UserEventStatus } from "../shared/api.ts";
import {
  BookmarkIcon,
  DismissIcon,
  GoingIcon,
  PeopleIcon,
  RestoreIcon,
  TrashIcon,
} from "./icons.tsx";
import { SCORE_PARTS } from "../lib/score-parts.ts";

/** The score as a stub numeral: amber stub for 8+, outlined dash while the AI score is pending. */
export function ScoreNumeral({ event, size }: { event: FeedEvent; size: "ticket" | "panel" }) {
  const bill = billing(event);
  const look =
    size === "panel"
      ? {
          headliner: "text-display-3xl text-accent",
          support: "text-display-3xl text-fg",
          pencilled: "text-display-2xl text-outline",
        }[bill]
      : {
          headliner: "text-display-2xl text-accent",
          support: "text-display-2xl text-ink",
          pencilled: "text-display-2xl text-ink-dim",
        }[bill];
  const display = bill === "pencilled" ? "–" : event.score;
  return (
    /* Keyed, so a new score replays the arrival (it rolls up one step, like a blind). */
    <span className="block overflow-hidden">
      <span
        key={`${event.scoreSource}-${String(display)}`}
        className={`type-display block animate-settle leading-numeral tabular-nums ${look}`}
        data-testid="score"
      >
        {display}
      </span>
    </span>
  );
}

function FooterButton({
  label,
  pressed,
  onClick,
  children,
  accent = false,
  danger = false,
  showLabel = false,
  ariaLabel,
}: {
  label: string;
  pressed?: boolean;
  onClick: () => void;
  children: ReactNode;
  accent?: boolean;
  danger?: boolean;
  showLabel?: boolean;
  ariaLabel?: string;
}) {
  const on = pressed === true;
  // On paper: ink pressed, amber only on the Going press (amber on ink, never on paper).
  const tone = on
    ? accent
      ? "bg-ink text-accent hover:bg-ink/90"
      : "bg-ink text-paper hover:bg-ink/90"
    : danger
      ? "text-ink-danger hover:bg-ink-danger/10"
      : "text-ink-dim hover:bg-ink/8 hover:text-ink";
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={pressed}
      aria-label={ariaLabel ?? label}
      title={showLabel ? undefined : label}
      className={`relative z-10 inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-control font-medium transition-[color,background-color,scale] duration-150 ease-out active:scale-97 ${showLabel ? "px-3" : ""} ${tone}`}
    >
      {children}
      {showLabel && <span>{label}</span>}
    </button>
  );
}

/** The deadline that matters, or how to get in, as a receipt line: label and value. */
function deadlineItem(event: FeedEvent): { label: string; value: string } | null {
  if (event.applyDeadline !== null) {
    return { label: "Apply by", value: formatDay(event.applyDeadline, event.timezone) };
  }
  if (event.accessType !== null) return { label: "Entry", value: ACCESS_LABEL[event.accessType] };
  return null;
}

/** One printed line: label, a dotted leader, the value. */
function LineItem({ label, children }: { label: string; children: ReactNode }) {
  return (
    <li className="type-data flex items-baseline gap-2">
      <span className="shrink-0 text-ink-dim">{label}</span>
      {/* A real space, so the line reads (and copies) as "Apply by 31 Jan 2027". */}{" "}
      <span aria-hidden="true" className="print-leader" />
      <span className="shrink-0 text-ink">{children}</span>
    </li>
  );
}

const STAMP: Partial<Record<UserEventStatus, string>> = {
  saved: "Saved",
  going: "Going",
  dismissed: "Void",
};

/** A barcode made from the event id: decoration that makes the paper read as a ticket. */
function Barcode({ id }: { id: number }) {
  // Park–Miller: the seed stays positive for any id (the landing's sample is -1), and every
  // bar and gap is at least 1 unit, so the loop always ends.
  let seed = ((Math.abs(id) + 1) * 7919) % 2147483647;
  const next = () => {
    seed = (seed * 48271) % 2147483647;
    return seed;
  };
  const bars: { x: number; w: number }[] = [];
  for (let x = 0; x < 92;) {
    const w = 1 + (next() % 3);
    bars.push({ x, w });
    x += w + 1 + (next() % 3);
  }
  return (
    <svg aria-hidden="true" viewBox="0 0 96 28" className="h-7 w-24 shrink-0 text-ink">
      {bars.map((bar) => (
        <rect key={bar.x} x={bar.x} y={0} width={bar.w} height={28} fill="currentColor" />
      ))}
    </svg>
  );
}

function Breakdown({ parts }: { parts: ScoreParts }) {
  return (
    <ul aria-label="Score breakdown" className="flex flex-col">
      {SCORE_PARTS.map((part) => (
        <LineItem key={part.key} label={part.label}>
          {parts[part.key]}/{part.max}
        </LineItem>
      ))}
    </ul>
  );
}

export interface EventCardProps {
  sample?: boolean;
  event: FeedEvent;
  onStatus: (event: FeedEvent, status: UserEventStatus | null) => void;
  onOpen: (event: FeedEvent) => void;
}

/**
 * An opportunity as a printed ticket, torn off the roll: the score in an ink box, the title and one
 * reason, then the score's four parts and the dates as printed line items, the actions and a
 * barcode at the foot. Your status is stamped across the corner. Everything else lives in the
 * details panel.
 */
export function EventCard({ event, onStatus, onOpen, sample = false }: EventCardProps) {
  const bill = billing(event);
  const line = lineOf(event.type);
  const closingLabel = sample ? null : closingBadgeLabel(event.applyDeadline, event.timezone);
  const { type, where } = typeAndPlace(event);
  const deadline = deadlineItem(event);
  const dates = shortDates(event);
  const toggle = (status: UserEventStatus) => {
    onStatus(event, event.status === status ? null : status);
  };
  const parts = event.scoreSource === "llm" ? event.scoreParts : null;
  const stamp = event.status === null ? undefined : STAMP[event.status];
  const box = {
    headliner: "bg-ink",
    support: "border-[3px] border-ink",
    pencilled: "border-[3px] border-dashed border-ink-dim",
  }[bill];

  return (
    <li
      className="ticket-shell flex min-w-0"
      data-testid="event-card"
      data-event-id={event.id}
      data-recommendation={!event.addedByMe && event.scoreSource === "llm" ? "" : undefined}
      data-flip-id={event.id}
    >
      <article
        className="ticket flex w-full flex-col gap-4 px-5 pb-6 pt-7"
        aria-labelledby={`ticket-${String(event.id)}`}
      >
        {stamp !== undefined && (
          <span
            aria-hidden="true"
            className={`ticket-stamp type-display pointer-events-none absolute bottom-6 right-4 px-2 py-0.5 text-display-md leading-none ${event.status === "dismissed" ? "text-ink-danger" : "text-ink"}`}
          >
            {stamp}
          </span>
        )}

        <div className="flex items-start gap-4" data-fly-part>
          <div
            role="img"
            aria-label={
              bill === "pencilled" ? "AI score pending" : `Score ${String(event.score)} out of 10`
            }
            className={`grid size-[4.5rem] shrink-0 place-items-center ${box}`}
          >
            <ScoreNumeral event={event} size="ticket" />
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-1 pt-1">
            <p className="flex min-w-0 items-center gap-2 text-ink-dim">
              <span
                aria-hidden="true"
                className={`h-[3px] w-3.5 shrink-0 rounded-pill ${line.dot}`}
              />
              <span className="truncate">
                <span className="font-semibold text-ink">{type}</span>
                {where}
              </span>
            </p>
            {event.goingCount > 0 && (
              <span
                className="type-data flex items-center gap-1 text-ink-dim"
                title={`${String(event.goingCount)} going`}
                data-testid="going-count"
              >
                <PeopleIcon className="size-4" />
                <span>{event.goingCount}</span>
                <span className="sr-only">going</span>
              </span>
            )}
          </div>
        </div>

        {(event.registration ||
          event.addedByMe ||
          (event.scoreSource === "llm" && event.scoreParts?.eligible === false)) && (
          <p className="type-data flex flex-wrap gap-1.5" data-fly-part>
            {event.registration && (
              <span className="bg-ink px-1.5 text-paper">
                {registrationLabels[event.registration]}
              </span>
            )}
            {event.addedByMe && <span className="border border-ink px-1.5">Added by you</span>}
            {event.scoreSource === "llm" && event.scoreParts?.eligible === false && (
              <span className="border border-ink-danger px-1.5 text-ink-danger">Not eligible</span>
            )}
          </p>
        )}

        <div className="flex flex-1 flex-col gap-2">
          <h2
            id={`ticket-${String(event.id)}`}
            className="text-title font-bold leading-tight tracking-[-0.01em]"
          >
            {/* The whole ticket opens the details: this button stretches over it. */}
            <button
              type="button"
              onClick={() => {
                onOpen(event);
              }}
              aria-haspopup="dialog"
              className="ticket-open line-clamp-3 text-left after:absolute after:inset-0"
            >
              {event.title}
            </button>
          </h2>
          <div data-fly-part>
            {bill === "pencilled" ? (
              <p className="text-ink-dim">AI score pending</p>
            ) : (
              <p className="line-clamp-2 text-ink-dim" data-testid="reason">
                <span className="sr-only">Why it fits you: </span>
                {event.reason}
              </p>
            )}
          </div>
        </div>

        <div aria-hidden="true" className="print-rule" />
        <div className="flex flex-col gap-3" data-fly-part>
          {parts !== null && <Breakdown parts={parts} />}
          <ul className="flex flex-col">
            <LineItem label="Dates">{dates ?? "TBA"}</LineItem>
            {deadline !== null && <LineItem label={deadline.label}>{deadline.value}</LineItem>}
          </ul>
          {closingLabel !== null && (
            <p className="type-data self-start bg-ink px-1.5 text-paper" data-testid="closing-soon">
              {closingLabel}
            </p>
          )}
        </div>
        <div aria-hidden="true" className="print-rule" />

        <div className="flex items-center justify-between gap-2" data-fly-part>
          <div
            className="-ml-2 flex shrink-0 items-center"
            role="group"
            aria-label={`Actions for ${event.title}`}
          >
            {event.status === "dismissed" ? (
              <>
                <FooterButton
                  label="Restore"
                  showLabel
                  onClick={() => {
                    onStatus(event, null);
                  }}
                >
                  <RestoreIcon />
                </FooterButton>
                <FooterButton
                  label="Remove"
                  ariaLabel="Remove permanently"
                  showLabel
                  danger
                  onClick={() => {
                    onStatus(event, "hidden");
                  }}
                >
                  <TrashIcon />
                </FooterButton>
              </>
            ) : (
              <>
                <FooterButton
                  label={event.status === "saved" ? "Saved" : "Save"}
                  pressed={event.status === "saved"}
                  onClick={() => {
                    toggle("saved");
                  }}
                >
                  <BookmarkIcon filled={event.status === "saved"} />
                </FooterButton>
                <FooterButton
                  label="Going"
                  accent
                  pressed={event.status === "going"}
                  onClick={() => {
                    toggle("going");
                  }}
                >
                  <GoingIcon filled={event.status === "going"} />
                </FooterButton>
                <FooterButton
                  label="Dismiss"
                  onClick={() => {
                    onStatus(event, "dismissed");
                  }}
                >
                  <DismissIcon />
                </FooterButton>
              </>
            )}
          </div>
          <Barcode id={event.id} />
        </div>
      </article>
    </li>
  );
}

export function EventCardSkeleton() {
  return (
    <li aria-hidden="true" className="ticket-shell flex min-w-0">
      <div className="ticket flex min-h-96 w-full flex-col gap-4 px-5 pb-6 pt-7 opacity-25">
        <div className="flex gap-4">
          <div className="size-[4.5rem] animate-pulse bg-ink/30" />
          <div className="flex flex-1 flex-col gap-2 pt-1">
            <div className="h-4 w-1/2 animate-pulse bg-ink/30" />
            <div className="h-4 w-1/3 animate-pulse bg-ink/20" />
          </div>
        </div>
        <div className="h-6 w-4/5 animate-pulse bg-ink/30" />
        <div className="h-4 w-2/3 animate-pulse bg-ink/20" />
        <div className="print-rule mt-auto" />
        <div className="h-4 w-full animate-pulse bg-ink/20" />
      </div>
    </li>
  );
}
