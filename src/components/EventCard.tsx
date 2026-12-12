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
import type { FeedEvent, UserEventStatus } from "../shared/api.ts";
import {
  BookmarkIcon,
  DismissIcon,
  GoingIcon,
  PeopleIcon,
  RestoreIcon,
  TrashIcon,
} from "./icons.tsx";
import { ScoreBars } from "./ScoreBars.tsx";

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
          headliner: "text-display-2xl text-ground",
          support: "text-display-2xl text-fg",
          pencilled: "text-display-xl text-outline",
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
  const tone = on
    ? accent
      ? "bg-accent text-ground hover:bg-accent/90"
      : "bg-fg text-ground hover:bg-fg-soft"
    : danger
      ? "text-danger hover:bg-danger/10"
      : "text-dim hover:bg-fg/8 hover:text-fg";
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

/** The deadline that matters, or how to get in. */
function deadlineNote(event: FeedEvent): string | null {
  if (event.applyDeadline !== null) {
    return `Apply by ${formatDay(event.applyDeadline, event.timezone)}`;
  }
  if (event.accessType !== null) return ACCESS_LABEL[event.accessType];
  return null;
}

export interface EventCardProps {
  event: FeedEvent;
  onStatus: (event: FeedEvent, status: UserEventStatus | null) => void;
  onOpen: (event: FeedEvent) => void;
}

/**
 * An opportunity as a transit ticket: the stub holds the score and its four parts, the body names
 * the line, the title and one line on why it fits. Everything else lives in the details panel.
 */
export function EventCard({ event, onStatus, onOpen }: EventCardProps) {
  const bill = billing(event);
  const line = lineOf(event.type);
  const closingLabel = closingBadgeLabel(event.applyDeadline, event.timezone);
  const { type, where } = typeAndPlace(event);
  const deadline = deadlineNote(event);
  const dates = shortDates(event);
  const toggle = (status: UserEventStatus) => {
    onStatus(event, event.status === status ? null : status);
  };
  const headliner = bill === "headliner";
  const parts = event.scoreSource === "llm" ? event.scoreParts : null;

  return (
    <li
      className="ticket-shell flex min-w-0"
      data-testid="event-card"
      data-event-id={event.id}
      data-recommendation={!event.addedByMe && event.scoreSource === "llm" ? "" : undefined}
      data-flip-id={event.id}
    >
      <article
        className="ticket flex min-h-56 w-full"
        aria-labelledby={`ticket-${String(event.id)}`}
      >
        <div
          className={`ticket-stub flex shrink-0 flex-col items-center justify-between gap-3 py-5 ${headliner ? "bg-accent" : "bg-fg/[0.035]"}`}
          data-fly-part
        >
          <div
            role="img"
            aria-label={
              bill === "pencilled" ? "AI score pending" : `Score ${String(event.score)} out of 10`
            }
          >
            <ScoreNumeral event={event} size="ticket" />
          </div>
          {parts !== null && <ScoreBars parts={parts} onAccent={headliner} />}
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-2 py-4 pl-5 pr-3">
          <div className="flex items-center justify-between gap-2" data-fly-part>
            <p className="flex min-w-0 items-center gap-2 text-dim">
              <span
                aria-hidden="true"
                className={`h-[3px] w-3.5 shrink-0 rounded-pill ${line.dot}`}
              />
              <span className="truncate">
                <span className="font-semibold text-fg">{type}</span>
                {where}
              </span>
            </p>
            {event.goingCount > 0 && (
              <span
                className="type-data flex shrink-0 items-center gap-1 text-dim"
                title={`${String(event.goingCount)} going`}
                data-testid="going-count"
              >
                <PeopleIcon className="size-4" />
                <span>{event.goingCount}</span>
                <span className="sr-only">going</span>
              </span>
            )}
          </div>

          {event.registration && (
            <p className="font-semibold text-accent">{registrationLabels[event.registration]}</p>
          )}
          {(event.addedByMe ||
            (event.scoreSource === "llm" && event.scoreParts?.eligible === false)) && (
            <p className="flex flex-wrap gap-1.5" data-fly-part>
              {event.addedByMe && (
                <span className="rounded-pill bg-fg/10 px-2.5 font-semibold leading-7 text-fg">
                  Added by you
                </span>
              )}
              {event.scoreSource === "llm" && event.scoreParts?.eligible === false && (
                <span className="rounded-pill border border-danger/50 px-2.5 font-semibold leading-7 text-danger">
                  Not eligible
                </span>
              )}
            </p>
          )}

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
              className="ticket-open line-clamp-3 rounded-control text-left after:absolute after:inset-0 after:rounded-card"
            >
              {event.title}
            </button>
          </h2>

          <div className="flex-1" data-fly-part>
            {bill === "pencilled" ? (
              <p className="text-dim">AI score pending</p>
            ) : (
              <p className="line-clamp-2 text-fg/75" data-testid="reason">
                <span className="sr-only">Why it fits you: </span>
                {event.reason}
              </p>
            )}
          </div>

          {deadline !== null && (
            <p className="type-data flex flex-wrap gap-x-2 text-dim" data-fly-part>
              <span>{deadline}</span>
              {closingLabel !== null && (
                <span data-testid="closing-soon" className="text-accent-text">
                  {closingLabel}
                </span>
              )}
            </p>
          )}

          <div
            className="flex items-center justify-between gap-2 border-t border-fg/8 pt-2"
            data-fly-part
          >
            <p className="type-data min-w-0 truncate text-fg">{dates ?? "Date TBA"}</p>
            <div
              className="-mr-1 flex shrink-0 items-center"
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
          </div>
        </div>
      </article>
    </li>
  );
}

export function EventCardSkeleton() {
  return (
    <li aria-hidden="true" className="ticket-shell flex min-w-0">
      <div className="ticket flex min-h-56 w-full">
        <div className="ticket-stub flex shrink-0 justify-center bg-fg/[0.035] py-5">
          <div className="skeleton h-12 w-12 rounded-control" />
        </div>
        <div className="flex flex-1 flex-col gap-3 py-5 pl-5 pr-4">
          <div className="skeleton h-4 w-1/3 rounded-pill" />
          <div className="skeleton h-6 w-4/5 rounded-control" />
          <div className="skeleton h-4 w-2/3 rounded-pill" />
          <div className="skeleton mt-auto h-4 w-1/2 rounded-pill" />
        </div>
      </div>
    </li>
  );
}
