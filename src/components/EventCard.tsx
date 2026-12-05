import { useEffect, useId, useState, type ReactNode } from "react";
import { api } from "../lib/api.ts";
import { TYPE_LABEL } from "../lib/feed-query.ts";
import { formatDay, formatEventDates, formatPlace } from "../lib/format.ts";
import type { FeedEvent, Goer, GoersResponse, UserEventStatus } from "../shared/api.ts";
import {
  BookmarkIcon,
  CalendarIcon,
  DismissIcon,
  GoingIcon,
  PeopleIcon,
  RestoreIcon,
  WarningIcon,
} from "./icons.tsx";

const ACCESS_LABEL = {
  open: "Open",
  application: "Application required",
  invite: "Invite only",
} as const;

function ScoreTile({ event }: { event: FeedEvent }) {
  const quick = event.scoreSource === "quick";
  const tone = quick
    ? "border border-dashed border-line bg-paper text-muted"
    : event.score >= 8
      ? "bg-accent text-card"
      : "bg-ink text-paper";
  return (
    <div
      className={`flex size-14 shrink-0 items-center justify-center rounded-2xl font-display transition-colors duration-300 ease-out sm:size-16 ${tone}`}
      aria-label={`Score ${String(event.score)} out of 10${quick ? ", quick match" : ""}`}
      role="img"
    >
      {/* Keyed, so a new score replays the arrival animation. */}
      <span
        key={`${event.scoreSource}-${String(event.score)}`}
        className="animate-rise text-3xl font-extrabold leading-none tabular-nums sm:text-4xl"
        data-testid="score"
      >
        {event.score}
      </span>
    </div>
  );
}

function ActionButton({
  label,
  pressed,
  onClick,
  children,
  accent = false,
  disabled = false,
  ariaLabel,
}: {
  label: string;
  pressed?: boolean;
  onClick: () => void;
  children: ReactNode;
  accent?: boolean;
  disabled?: boolean;
  ariaLabel?: string;
}) {
  const on = pressed === true;
  const tone = on ? (accent ? "text-accent-ink" : "text-ink") : "text-muted hover:text-ink";
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={pressed}
      aria-label={ariaLabel}
      className={`flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-xl px-1 transition-[color,background-color,transform] duration-150 hover:bg-paper active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent ${tone} ${on ? "font-semibold" : "font-medium"}`}
    >
      {children}
      <span>{label}</span>
    </button>
  );
}

/** "N going" (opted-in goers only); tapping it lists their names and social links. */
function WhosGoing({
  eventId,
  count,
  refreshKey,
}: {
  eventId: number;
  count: number;
  /** Changes after this user's Going write lands, so an open list refetches. */
  refreshKey: number;
}) {
  const [open, setOpen] = useState(false);
  const [goers, setGoers] = useState<Goer[] | "error" | null>(null);
  const listId = useId();

  useEffect(() => {
    if (!open) return;
    const run = { active: true };
    api<GoersResponse>(`/events/${String(eventId)}/goers`)
      .then((body) => {
        if (run.active) setGoers(body.goers);
      })
      .catch(() => {
        if (run.active) setGoers("error");
      });
    return () => {
      run.active = false;
    };
  }, [open, eventId, refreshKey]);

  return (
    <div className="flex flex-col gap-2" data-testid="whos-going">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => {
          setOpen((value) => !value);
        }}
        className="inline-flex min-h-10 items-center gap-1.5 self-start rounded-pill border border-line px-3 font-medium transition-colors duration-150 hover:border-ink/40"
      >
        <PeopleIcon className="size-4 text-accent-ink" />
        <span>{count} going</span>
      </button>
      {open && (
        <div id={listId} className="animate-rise">
          {goers === null ? (
            <p className="text-muted">Loading who's going…</p>
          ) : goers === "error" ? (
            <p className="text-muted">Couldn't load who's going.</p>
          ) : goers.length === 0 ? (
            <p className="text-muted">No one has shared that they're going yet.</p>
          ) : (
            <ul className="flex flex-wrap gap-x-3 gap-y-1" aria-label="Who's going">
              {goers.map((goer, index) => (
                <li key={`${goer.displayName}-${String(index)}`}>
                  {goer.socialUrl === null ? (
                    <span>{goer.displayName}</span>
                  ) : (
                    <a
                      href={goer.socialUrl}
                      target="_blank"
                      rel="noopener noreferrer nofollow"
                      className="font-medium underline underline-offset-4 hover:text-accent-ink"
                    >
                      {goer.displayName}
                    </a>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

export interface EventCardProps {
  event: FeedEvent;
  onStatus: (event: FeedEvent, status: UserEventStatus | null) => void;
  onCalendar: (event: FeedEvent) => void;
  /** Bumped after each Going write this session; open goer lists refetch. */
  goersKey?: number;
}

export function EventCard({ event, onStatus, onCalendar, goersKey = 0 }: EventCardProps) {
  const quick = event.scoreSource === "quick";
  const toggle = (status: UserEventStatus) => {
    onStatus(event, event.status === status ? null : status);
  };
  const facts: { label: string; value: string }[] = [];
  if (event.prizes !== null) facts.push({ label: "Prizes", value: event.prizes });
  if (event.travelSupport !== null)
    facts.push({ label: "Travel support", value: event.travelSupport });
  if (event.cost !== null) facts.push({ label: "Cost", value: event.cost });

  return (
    <li
      className="flex flex-col rounded-card border border-line bg-card"
      data-testid="event-card"
      data-event-id={event.id}
      data-flip-id={event.id}
    >
      <article className="flex flex-col gap-3 p-4 sm:p-5">
        <div className="flex gap-4">
          <ScoreTile event={event} />
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            {event.addedByMe && (
              <p className="self-start rounded-pill bg-accent-soft px-2.5 font-semibold text-accent-ink">
                Added by you
              </p>
            )}
            <p className="text-muted">
              <span className="font-medium text-ink">{TYPE_LABEL[event.type] ?? event.type}</span>
              {" · "}
              {formatPlace(event)}
            </p>
            <h2 className="text-xl font-bold leading-tight tracking-tight">
              <a
                href={event.url}
                target="_blank"
                rel="noreferrer"
                className="underline-offset-4 hover:underline"
              >
                {event.title}
              </a>
            </h2>
            <p className="text-muted">
              {formatEventDates(event.startsAt, event.endsAt, event.timezone)}
              {event.organiser !== null && <> · {event.organiser}</>}
            </p>
          </div>
        </div>

        {quick ? (
          <p className="text-muted">
            <span className="font-medium">Quick match</span>
            {event.summary !== null && <> · {event.summary}</>}
          </p>
        ) : (
          <p
            className="animate-rise rounded-xl bg-accent-soft/60 px-3 py-2"
            data-testid="reason"
          >
            <span className="sr-only">Why it fits you: </span>
            {event.reason}
          </p>
        )}

        {(event.accessType !== null || facts.length > 0) && (
          <dl className="flex flex-col gap-1">
            {event.accessType !== null && (
              <div>
                <dt className="sr-only">Access</dt>
                <dd>
                  <span className="font-semibold">{ACCESS_LABEL[event.accessType]}</span>
                  {event.applyDeadline !== null && (
                    <> · apply by {formatDay(event.applyDeadline, event.timezone)}</>
                  )}
                  {event.resultsDate !== null && (
                    <> · results {formatDay(event.resultsDate, event.timezone)}</>
                  )}
                </dd>
              </div>
            )}
            {facts.map((fact) => (
              <div key={fact.label} className="flex gap-1.5">
                <dt className="text-muted">{fact.label}:</dt>
                <dd className="min-w-0">{fact.value}</dd>
              </div>
            ))}
          </dl>
        )}

        {event.goingCount > 0 && <WhosGoing eventId={event.id} count={event.goingCount} refreshKey={goersKey} />}

        {event.unverifiedFields.length > 0 && (
          <p className="flex items-start gap-1.5 text-muted" data-testid="unverified">
            <WarningIcon className="mt-1 size-4 shrink-0 text-accent-ink" />
            <span>
              <span className="font-medium text-accent-ink">Unverified:</span>{" "}
              {event.unverifiedFields.join(", ")}. Check the event page.
            </span>
          </p>
        )}
      </article>

      <div
        className="grid grid-cols-4 gap-1 border-t border-line px-2 py-1.5"
        role="group"
        aria-label={`Actions for ${event.title}`}
      >
        <ActionButton
          label={event.status === "saved" ? "Saved" : "Save"}
          pressed={event.status === "saved"}
          onClick={() => {
            toggle("saved");
          }}
        >
          <BookmarkIcon filled={event.status === "saved"} />
        </ActionButton>
        <ActionButton
          label="Going"
          accent
          pressed={event.status === "going"}
          onClick={() => {
            toggle("going");
          }}
        >
          <GoingIcon filled={event.status === "going"} />
        </ActionButton>
        <ActionButton
          label="Calendar"
          ariaLabel="Add to calendar"
          disabled={event.startsAt === null}
          onClick={() => {
            onCalendar(event);
          }}
        >
          <CalendarIcon />
        </ActionButton>
        {event.status === "dismissed" ? (
          <ActionButton
            label="Restore"
            onClick={() => {
              onStatus(event, null);
            }}
          >
            <RestoreIcon />
          </ActionButton>
        ) : (
          <ActionButton
            label="Dismiss"
            onClick={() => {
              onStatus(event, "dismissed");
            }}
          >
            <DismissIcon />
          </ActionButton>
        )}
      </div>
    </li>
  );
}

export function EventCardSkeleton() {
  return (
    <li
      aria-hidden="true"
      className="flex flex-col gap-3 rounded-card border border-line bg-card p-4 sm:p-5"
    >
      <div className="flex gap-4">
        <div className="size-14 shrink-0 animate-pulse rounded-2xl bg-paper sm:size-16" />
        <div className="flex flex-1 flex-col gap-2 pt-1">
          <div className="h-4 w-1/3 animate-pulse rounded-pill bg-paper" />
          <div className="h-5 w-4/5 animate-pulse rounded-pill bg-paper" />
          <div className="h-4 w-1/2 animate-pulse rounded-pill bg-paper" />
        </div>
      </div>
      <div className="h-4 w-full animate-pulse rounded-pill bg-paper" />
      <div className="h-4 w-2/3 animate-pulse rounded-pill bg-paper" />
    </li>
  );
}
