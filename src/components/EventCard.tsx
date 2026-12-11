import type { ReactNode } from "react";
import { formatDay, formatEventDates } from "../lib/format.ts";
import { ACCESS_LABEL, billing, closingBadgeLabel, stubDate, typeAndPlace } from "../lib/ticket.ts";
import type { FeedEvent, UserEventStatus } from "../shared/api.ts";
import {
  BookmarkIcon,
  DismissIcon,
  GoingIcon,
  PeopleIcon,
  RestoreIcon,
  TrashIcon,
} from "./icons.tsx";

/** The score as a stub numeral. Size and colour carry the billing, as on the old bill. */
export function ScoreNumeral({ event, size }: { event: FeedEvent; size: "ticket" | "panel" }) {
  const bill = billing(event);
  const look =
    size === "panel"
      ? {
          headliner: "text-bill-3xl text-accent-ink",
          support: "text-bill-3xl text-ink",
          pencilled: "text-bill-2xl text-outline",
        }[bill]
      : {
          headliner: "text-bill-3xl text-ink sm:text-bill-4xl",
          support: "text-bill-2xl text-ink",
          pencilled: "text-bill-xl text-outline",
        }[bill];
  const display = bill === "pencilled" ? "—" : event.score;
  return (
    /* Keyed, so a new score replays the arrival animation. */
    <span
      key={`${event.scoreSource}-${String(display)}`}
      className={`block animate-settle font-bill leading-numeral tabular-nums ${look}`}
      data-testid="score"
    >
      {display}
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
      ? "bg-accent text-ink hover:bg-accent/90"
      : "bg-ink text-paper hover:bg-ink-soft"
    : danger
      ? "text-danger hover:bg-danger/10"
      : "text-muted hover:bg-ink/5 hover:text-ink";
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

/** One line under the reason: the deadline that matters, or how to get in. */
function footerNote(event: FeedEvent): string | null {
  if (event.applyDeadline !== null) {
    return `Apply by ${formatDay(event.applyDeadline, event.timezone)}`;
  }
  if (event.accessType !== null) return ACCESS_LABEL[event.accessType];
  return null;
}

export interface EventCardProps {
  event: FeedEvent;
  /** Headliners get the big ticket: orange stub, bigger title, longer reason. */
  featured?: boolean;
  /** Grid placement on the wall's shared 6-column grid (xl), so every row shares gutters. */
  span?: string;
  onStatus: (event: FeedEvent, status: UserEventStatus | null) => void;
  onOpen: (event: FeedEvent) => void;
}

/** An opportunity as a festival ticket: the stub holds the score, the body says why it fits. */
export function EventCard({
  event,
  featured = false,
  span = "",
  onStatus,
  onOpen,
}: EventCardProps) {
  const bill = billing(event);
  const big = featured && bill === "headliner";
  const closingLabel = closingBadgeLabel(event.applyDeadline, event.timezone);
  const { type, where } = typeAndPlace(event);
  const note = footerNote(event);
  const date = stubDate(event);
  const toggle = (status: UserEventStatus) => {
    onStatus(event, event.status === status ? null : status);
  };
  const stubTone =
    bill === "headliner" ? "bg-accent" : bill === "support" ? "bg-paper" : "bg-paper/60";

  return (
    <li
      className={`ticket-shell flex min-w-0 ${span}`}
      data-testid="event-card"
      data-event-id={event.id}
      data-flip-id={event.id}
    >
      <article
        className={`ticket flex w-full ${big ? "ticket-headliner min-h-72" : "min-h-56"}`}
        aria-labelledby={`ticket-${String(event.id)}`}
      >
        <div
          className={`ticket-stub flex shrink-0 flex-col items-center justify-between gap-3 py-5 ${stubTone}`}
          data-fly-part
        >
          <div
            role="img"
            aria-label={
              bill === "pencilled" ? "AI score pending" : `Score ${String(event.score)} out of 10`
            }
            className="flex flex-col items-center"
          >
            <ScoreNumeral event={event} size="ticket" />
            {bill !== "pencilled" && (
              <span
                aria-hidden="true"
                className={`mt-1 tabular-nums ${bill === "headliner" ? "text-ink" : "text-muted"}`}
              >
                of 10
              </span>
            )}
          </div>
          <div className="flex flex-col items-center gap-2">
            {event.goingCount > 0 && (
              <span
                className={`flex items-center gap-1 font-medium ${bill === "headliner" ? "text-ink" : "text-muted"}`}
                title={`${String(event.goingCount)} going`}
                data-testid="going-count"
              >
                <PeopleIcon className="size-4" />
                <span className="tabular-nums">{event.goingCount}</span>
                <span className="sr-only">going</span>
              </span>
            )}
            {/* The stub's printed date, as on a real ticket: day over month. */}
            {date !== null && (
              <span
                aria-hidden="true"
                className={`flex flex-col items-center border-t pt-2 font-bill leading-none text-ink ${bill === "headliner" ? "border-ink/30" : "border-ink/15"}`}
              >
                <span className="text-bill-md tabular-nums">{date.day}</span>
                <span className="font-sans text-base font-semibold">{date.month}</span>
              </span>
            )}
          </div>
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-2 py-5 pl-5 pr-4 sm:pl-6 sm:pr-5">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-muted" data-fly-part>
            <span className="min-w-0">
              <span className="font-semibold text-ink">{type}</span>
              {where}
            </span>
          </p>
          {(event.addedByMe ||
            closingLabel !== null ||
            (event.scoreSource === "llm" && event.scoreParts?.eligible === false)) && (
            <p className="flex flex-wrap gap-1.5" data-fly-part>
              {event.addedByMe && (
                <span className="rounded-pill bg-ink px-2.5 font-semibold leading-7 text-paper">
                  Added by you
                </span>
              )}
              {event.scoreSource === "llm" && event.scoreParts?.eligible === false && (
                <span className="rounded-pill border border-danger/40 px-2.5 font-semibold leading-7 text-danger">
                  Not eligible
                </span>
              )}
              {closingLabel !== null && (
                <span
                  data-testid="closing-soon"
                  className="rounded-pill bg-accent-soft px-2.5 font-semibold leading-7 text-accent-ink"
                >
                  {closingLabel}
                </span>
              )}
            </p>
          )}

          <h2
            id={`ticket-${String(event.id)}`}
            className={`font-bill break-words ${big ? "text-bill-lg sm:text-bill-xl" : "text-bill-md"}`}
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
          <p className="text-muted" data-fly-part>
            {formatEventDates(event.startsAt, event.endsAt, event.timezone)}
            {event.organiser !== null && <>, by {event.organiser}</>}
          </p>

          <div className="flex-1" data-fly-part>
            {bill === "pencilled" ? (
              <p className="text-muted">
                <span className="font-semibold text-ink">AI score pending</span>, updates
                automatically.
              </p>
            ) : (
              <p
                className={`font-medium text-ink ${big ? "line-clamp-3 text-lg" : "line-clamp-2"}`}
                data-testid="reason"
              >
                <span className="sr-only">Why it fits you: </span>
                {event.reason}
              </p>
            )}
          </div>

          <div
            className="mt-1 flex flex-wrap items-center justify-between gap-x-2 border-t border-ink/10 pt-2"
            data-fly-part
          >
            <p className="min-w-0 text-muted">{note}</p>
            <div
              className="-mr-2 flex shrink-0 items-center gap-0.5"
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
                    showLabel={big}
                    accent
                    pressed={event.status === "going"}
                    onClick={() => {
                      toggle("going");
                    }}
                  >
                    <GoingIcon filled={event.status === "going"} />
                  </FooterButton>
                  <span aria-hidden="true" className="mx-1 h-5 w-px bg-ink/15" />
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

export function EventCardSkeleton({ featured = false }: { featured?: boolean }) {
  return (
    <li aria-hidden="true" className="ticket-shell flex min-w-0">
      <div className={`ticket flex w-full ${featured ? "ticket-headliner min-h-72" : "min-h-56"}`}>
        <div className="ticket-stub flex shrink-0 justify-center bg-paper py-5">
          <div className="h-14 w-10 skeleton rounded-control" />
        </div>
        <div className="flex flex-1 flex-col gap-3 py-5 pl-6 pr-5">
          <div className="h-4 w-1/3 skeleton rounded-pill" />
          <div className="h-7 w-4/5 skeleton rounded-control" />
          <div className="h-4 w-1/2 skeleton rounded-pill" />
          <div className="mt-auto h-4 w-2/3 skeleton rounded-pill" />
        </div>
      </div>
    </li>
  );
}
