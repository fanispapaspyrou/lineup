import { useEffect, useId, useState, type ReactNode } from "react";
import { api } from "../lib/api.ts";
import { TYPE_LABEL } from "../lib/feed-query.ts";
import { formatDay, formatEventDates, formatPlace } from "../lib/format.ts";
import type { FeedEvent, Goer, GoersResponse, ScoreParts, UserEventStatus } from "../shared/api.ts";
import {
  BookmarkIcon,
  CalendarIcon,
  ChevronIcon,
  DismissIcon,
  GoingIcon,
  PeopleIcon,
  RestoreIcon,
  TrashIcon,
  WarningIcon,
} from "./icons.tsx";

const ACCESS_LABEL = {
  open: "Open",
  application: "Application required",
  invite: "Invite only",
} as const;

/** Billing follows the score: an 8+ is a headliner, a Quick match is pencilled in. */
function billing(event: FeedEvent): "headliner" | "support" | "pencilled" {
  if (event.scoreSource === "quick") return "pencilled";
  return event.score >= 8 ? "headliner" : "support";
}

const PART_LABELS: { key: Exclude<keyof ScoreParts, "eligible">; label: string; max: number }[] = [
  { key: "fit", label: "Topic fit", max: 3 },
  { key: "payoff", label: "Payoff", max: 3 },
  { key: "handsOn", label: "Hands-on", max: 2 },
  { key: "logistics", label: "Getting there", max: 2 },
];

function ScoreNumeral({
  event,
  breakdownId,
  breakdownOpen,
  onToggleBreakdown,
}: {
  event: FeedEvent;
  breakdownId: string;
  breakdownOpen: boolean;
  onToggleBreakdown: (() => void) | null;
}) {
  const bill = billing(event);
  // Billing steps down per tier, as on a real bill: size and colour both carry the score.
  const look = {
    headliner: "text-bill-3xl text-accent sm:text-bill-4xl",
    support: "text-bill-xl text-ink sm:text-bill-2xl",
    pencilled: "text-bill-lg text-outline sm:text-bill-xl",
  }[bill];
  const display = bill === "pencilled" ? "—" : event.score;
  const numeral = (
    /* Keyed, so a new score replays the arrival animation. */
    <span
      key={`${event.scoreSource}-${String(display)}`}
      className={`block animate-settle font-bill leading-numeral tabular-nums ${look}`}
      data-testid="score"
    >
      {display}
    </span>
  );
  if (onToggleBreakdown !== null) {
    return (
      <div className="w-16 shrink-0 sm:w-24">
        <button
          type="button"
          onClick={onToggleBreakdown}
          aria-expanded={breakdownOpen}
          aria-controls={breakdownId}
          aria-label={`Score ${String(event.score)} out of 10. Toggle score breakdown`}
          className="block rounded-control text-left transition-opacity duration-150 hover:opacity-80 active:scale-97"
        >
          {numeral}
        </button>
      </div>
    );
  }
  return (
    <div
      className="w-16 shrink-0 sm:w-24"
      aria-label={
        bill === "pencilled" ? "AI score pending" : `Score ${String(event.score)} out of 10`
      }
      role="img"
    >
      {numeral}
    </div>
  );
}

function ScoreBreakdown({
  parts,
  score,
  tier,
  travelSupport,
  id,
}: {
  parts: ScoreParts;
  score: number;
  tier: FeedEvent["tier"];
  travelSupport: string | null;
  id: string;
}) {
  const rawSum = parts.fit + parts.payoff + parts.handsOn + parts.logistics;
  const abroadOrdinary = tier === "abroad" && travelSupport === null && parts.payoff < 2;
  const capNote = !parts.eligible
    ? "Scored 0 because eligibility doesn't match your profile."
    : parts.fit === 0 && rawSum > score
      ? "Capped at 2 because the topic is outside your interests."
      : abroadOrdinary && rawSum > score
        ? "Capped at 5: long-distance travel without funding needs standout payoff."
        : null;
  return (
    <div
      id={id}
      data-testid="score-breakdown"
      className="flex w-full animate-rise flex-col gap-2 rounded-control border border-ink/20 bg-card px-4 py-3"
    >
      <dl className="grid grid-cols-2 gap-x-6 gap-y-1.5">
        {PART_LABELS.map(({ key, label, max }) => (
          <div key={key} className="flex items-baseline justify-between gap-2">
            <dt className="text-muted">{label}</dt>
            <dd className="font-semibold tabular-nums text-ink">
              {parts[key]}/{max}
            </dd>
          </div>
        ))}
      </dl>
      {capNote !== null && <p className="text-muted">{capNote}</p>}
    </div>
  );
}

function ActionButton({
  label,
  pressed,
  onClick,
  children,
  accent = false,
  danger = false,
  disabled = false,
  ariaLabel,
}: {
  label: string;
  pressed?: boolean;
  onClick: () => void;
  children: ReactNode;
  accent?: boolean;
  danger?: boolean;
  disabled?: boolean;
  ariaLabel?: string;
}) {
  const on = pressed === true;
  const tone = on
    ? accent
      ? "bg-accent text-ink hover:bg-accent/90"
      : "bg-ink text-paper hover:bg-ink-soft"
    : danger
      ? "text-danger hover:bg-danger/10"
      : "text-ink hover:bg-ink/5";
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={pressed}
      aria-label={ariaLabel}
      className={`flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-control px-1 [&>svg]:shrink-0 sm:min-h-11 sm:flex-row sm:gap-1.5 font-medium transition-[color,background-color,scale] duration-150 ease-out active:scale-97 disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent disabled:active:scale-100 sm:px-3 ${tone}`}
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
        className="inline-flex min-h-10 items-center gap-1.5 self-start rounded-pill border border-ink/25 bg-card px-3 font-medium transition-[border-color,scale] duration-150 ease-out hover:border-ink active:scale-97"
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
  const [breakdownOpen, setBreakdownOpen] = useState(false);
  const breakdownId = useId();
  const bill = billing(event);
  const hasParts = event.scoreSource === "llm" && event.scoreParts !== null;
  const toggleBreakdown = hasParts
    ? () => {
        setBreakdownOpen((open) => !open);
      }
    : null;
  const toggle = (status: UserEventStatus) => {
    onStatus(event, event.status === status ? null : status);
  };
  const facts: { label: string; value: string }[] = [];
  if (event.prizes !== null) facts.push({ label: "Prizes", value: event.prizes });
  if (event.travelSupport !== null)
    facts.push({ label: "Travel support", value: event.travelSupport });
  if (event.selectivity !== null) facts.push({ label: "Selectivity", value: event.selectivity });
  if (event.cost !== null) facts.push({ label: "Cost", value: event.cost });
  const type = TYPE_LABEL[event.type] ?? event.type;
  // Link and RSS events can arrive with no venue at all: then the type stands alone.
  const place = formatPlace(event).trim();

  return (
    <li
      className={`flex flex-col gap-4 py-6 ${
        bill === "headliner" ? "border-t-3 border-ink" : "border-t border-ink/30"
      }`}
      data-testid="event-card"
      data-event-id={event.id}
      data-flip-id={event.id}
    >
      <article className="flex flex-col gap-4">
        <div className="flex gap-3 sm:gap-4">
          <ScoreNumeral
            event={event}
            breakdownId={breakdownId}
            breakdownOpen={breakdownOpen}
            onToggleBreakdown={toggleBreakdown}
          />
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-muted">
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
              <span>
                <span className="font-semibold text-ink">{type}</span>
                {event.isOnline ? ", online" : place === "" ? "" : ` in ${place}`}
              </span>
            </p>
            <h2
              className={`font-bill break-words ${
                bill === "headliner"
                  ? "text-bill-xl sm:text-bill-2xl"
                  : "text-bill-md sm:text-bill-lg"
              }`}
            >
              <a
                href={event.url}
                target="_blank"
                rel="noreferrer"
                className="decoration-2 hover:underline"
              >
                {event.title}
              </a>
            </h2>
            <p className="text-muted">
              {formatEventDates(event.startsAt, event.endsAt, event.timezone)}
              {event.organiser !== null && <>, by {event.organiser}</>}
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-3 sm:pl-28">
          {bill === "pencilled" ? (
            <p className="text-muted">
              <span className="font-semibold text-ink">AI score pending</span> — updates
              automatically.
              {event.summary !== null && <> {event.summary}</>}
            </p>
          ) : (
            <div className="flex flex-col items-start gap-1.5">
              <p
                className={`animate-rise font-medium text-ink ${bill === "headliner" ? "text-lg" : ""}`}
                data-testid="reason"
              >
                <span className="sr-only">Why it fits you: </span>
                {event.reason}
              </p>
              {hasParts && (
                <button
                  type="button"
                  aria-expanded={breakdownOpen}
                  aria-controls={breakdownId}
                  onClick={() => {
                    setBreakdownOpen((open) => !open);
                  }}
                  className="inline-flex min-h-10 items-center gap-1 text-muted underline decoration-line underline-offset-4 transition-colors duration-150 hover:text-ink hover:decoration-ink"
                >
                  <span>Why this score?</span>
                  <ChevronIcon open={breakdownOpen} />
                </button>
              )}
              {breakdownOpen && event.scoreParts !== null && (
                <ScoreBreakdown
                  id={breakdownId}
                  parts={event.scoreParts}
                  score={event.score}
                  tier={event.tier}
                  travelSupport={event.travelSupport}
                />
              )}
            </div>
          )}

          {(event.accessType !== null || facts.length > 0) && (
            <dl className="flex flex-col gap-1">
              {event.accessType !== null && (
                <div>
                  <dt className="sr-only">Access</dt>
                  <dd>
                    <span className="font-semibold">{ACCESS_LABEL[event.accessType]}</span>
                    {event.applyDeadline !== null && (
                      <>, apply by {formatDay(event.applyDeadline, event.timezone)}</>
                    )}
                    {event.resultsDate !== null && (
                      <>, results {formatDay(event.resultsDate, event.timezone)}</>
                    )}
                  </dd>
                </div>
              )}
              {facts.map((fact) => (
                <div key={fact.label} className="flex gap-2">
                  <dt className="shrink-0 text-muted">{fact.label}</dt>
                  <dd className="min-w-0">{fact.value}</dd>
                </div>
              ))}
            </dl>
          )}

          {event.goingCount > 0 && (
            <WhosGoing eventId={event.id} count={event.goingCount} refreshKey={goersKey} />
          )}

          {event.unverifiedFields.length > 0 && (
            <p className="flex items-start gap-1.5 text-muted" data-testid="unverified">
              <WarningIcon className="mt-1 size-4 shrink-0 text-accent-ink" />
              <span>
                <span className="font-semibold text-accent-ink">Unverified:</span>{" "}
                {event.unverifiedFields.join(", ")}. Check the event page.
              </span>
            </p>
          )}
        </div>
      </article>

      {event.status === "dismissed" ? (
        <div
          className="-mx-2 grid grid-cols-2 gap-1 sm:mx-0 sm:ml-25 sm:flex sm:flex-wrap"
          role="group"
          aria-label={`Actions for ${event.title}`}
        >
          <ActionButton
            label="Restore"
            onClick={() => {
              onStatus(event, null);
            }}
          >
            <RestoreIcon />
          </ActionButton>
          <ActionButton
            label="Remove"
            ariaLabel="Remove permanently"
            danger
            onClick={() => {
              onStatus(event, "hidden");
            }}
          >
            <TrashIcon />
          </ActionButton>
        </div>
      ) : (
        <div
          className="-mx-2 grid grid-cols-4 gap-1 sm:mx-0 sm:ml-25 sm:flex sm:flex-wrap"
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
          <ActionButton
            label="Dismiss"
            onClick={() => {
              onStatus(event, "dismissed");
            }}
          >
            <DismissIcon />
          </ActionButton>
        </div>
      )}
    </li>
  );
}

export function EventCardSkeleton() {
  return (
    <li aria-hidden="true" className="flex flex-col gap-4 border-t border-ink/30 py-6">
      <div className="flex gap-3 sm:gap-4">
        <div className="h-12 w-16 shrink-0 animate-pulse rounded-control bg-line/60 sm:w-24" />
        <div className="flex flex-1 flex-col gap-2.5 pt-1">
          <div className="h-4 w-1/3 animate-pulse rounded-pill bg-line/60" />
          <div className="h-7 w-4/5 animate-pulse rounded-control bg-line/60" />
          <div className="h-4 w-1/2 animate-pulse rounded-pill bg-line/60" />
        </div>
      </div>
      <div className="h-12 animate-pulse rounded-control bg-line/40 sm:ml-28" />
    </li>
  );
}
