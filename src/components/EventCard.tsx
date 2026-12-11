import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type Ref,
} from "react";
import { api } from "../lib/api.ts";
import { buildAskAiPrompt, chatGptUrl, claudeUrl, type AskAiProfile } from "../lib/ask-ai.ts";
import { TYPE_LABEL } from "../lib/feed-query.ts";
import { formatDay, formatEventDates, formatPlace, safeHttpUrl } from "../lib/format.ts";
import { googleCalendarUrl, googleDeadlineCalendarUrl } from "../lib/ics.ts";
import { isPartTimeRole } from "../shared/part-time.ts";
import { hasTravelFunding } from "../shared/travel.ts";
import type { FeedEvent, Goer, GoersResponse, ScoreParts, UserEventStatus } from "../shared/api.ts";
import {
  BookmarkIcon,
  CalendarIcon,
  ChevronIcon,
  CopyIcon,
  DismissIcon,
  DownloadIcon,
  ExternalIcon,
  GoingIcon,
  PeopleIcon,
  RestoreIcon,
  SparkleIcon,
  TrashIcon,
  WarningIcon,
} from "./icons.tsx";

const ACCESS_LABEL = {
  open: "Open",
  application: "Application required",
  invite: "Invite only",
} as const;

const DAY_MS = 86_400_000;
const CLOSING_BADGE_DAYS = 14;

function localIsoDay(date: Date, timezone: string): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

/** Shows a crisp urgency pill when an application deadline is within 14 calendar days. */
function closingBadgeLabel(applyDeadline: string | null, timezone: string): string | null {
  if (applyDeadline === null) return null;
  const deadlineMs = Date.parse(applyDeadline);
  const now = new Date();
  if (deadlineMs < now.getTime()) return null;
  const todayDay = localIsoDay(now, timezone);
  const deadlineDay = localIsoDay(new Date(deadlineMs), timezone);
  const diffDays = Math.round(
    (Date.parse(`${deadlineDay}T00:00:00Z`) - Date.parse(`${todayDay}T00:00:00Z`)) / DAY_MS,
  );
  if (diffDays < 0 || diffDays > CLOSING_BADGE_DAYS) return null;
  if (diffDays === 0) return "Closes today";
  if (diffDays === 1) return "Closes tomorrow";
  return `Closes in ${String(diffDays)} days`;
}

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
  partTime,
  id,
}: {
  parts: ScoreParts;
  score: number;
  tier: FeedEvent["tier"];
  travelSupport: string | null;
  partTime: boolean;
  id: string;
}) {
  const rawSum = parts.fit + parts.payoff + parts.handsOn + parts.logistics;
  const abroadOrdinary = tier === "abroad" && !hasTravelFunding(travelSupport) && parts.payoff < 2;
  const capNote = !parts.eligible
    ? "Scored 0 because eligibility doesn't match your profile."
    : parts.fit === 0 && rawSum > score
      ? "Capped at 2 because the topic is outside your interests."
      : tier === "online" && parts.payoff === 0 && rawSum > score
        ? "Capped at 3: an online event with little to win beyond taking part."
        : parts.fit === 1 && rawSum > score
          ? "Capped at 5 because the topic is only loosely related to your interests."
          : tier === "abroad" && partTime && rawSum > score
            ? "Capped at 5: a part-time role abroad is practical only if you already live there."
            : abroadOrdinary && rawSum > score
              ? "Capped at 5: long-distance travel without funding needs standout payoff."
              : tier === "online" && parts.payoff === 1 && rawSum > score
                ? "Capped at 5: an online event with modest prizes or perks."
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
  ariaExpanded,
  ariaHaspopup,
  buttonRef,
}: {
  label: string;
  pressed?: boolean;
  onClick: () => void;
  children: ReactNode;
  accent?: boolean;
  danger?: boolean;
  disabled?: boolean;
  ariaLabel?: string;
  ariaExpanded?: boolean;
  ariaHaspopup?: "menu";
  buttonRef?: Ref<HTMLButtonElement>;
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
      ref={buttonRef}
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={pressed}
      aria-expanded={ariaExpanded}
      aria-haspopup={ariaHaspopup}
      aria-label={ariaLabel}
      className={`flex min-h-14 w-full flex-col items-center justify-center gap-0.5 rounded-control px-1 [&>svg]:shrink-0 sm:min-h-11 sm:w-auto sm:flex-row sm:gap-1.5 font-medium transition-[color,background-color,scale] duration-150 ease-out active:scale-97 disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent disabled:active:scale-100 sm:px-3 ${tone}`}
    >
      {children}
      <span>{label}</span>
    </button>
  );
}

const menuPanelClass =
  "absolute top-full z-20 mt-1.5 flex animate-pop flex-col rounded-control border border-ink/20 bg-card p-1.5 shadow-toast";
const menuItemClass =
  "flex min-h-11 w-full items-center gap-2.5 rounded-control px-3 text-left font-medium text-ink transition-colors duration-150 hover:bg-ink/5 active:scale-97";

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
              {goers.map((goer, index) => {
                const socialHref = safeHttpUrl(goer.socialUrl);
                return (
                  <li key={`${goer.displayName}-${String(index)}`}>
                    {socialHref === null ? (
                      <span>{goer.displayName}</span>
                    ) : (
                      <a
                        href={socialHref}
                        target="_blank"
                        rel="noopener noreferrer nofollow"
                        className="font-medium underline underline-offset-4 hover:text-accent-ink"
                      >
                        {goer.displayName}
                      </a>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

export interface EventCardProps {
  event: FeedEvent;
  profile?: AskAiProfile | null;
  onStatus: (event: FeedEvent, status: UserEventStatus | null) => void;
  onCalendar: (event: FeedEvent) => void;
  onDeadlineCalendar?: (event: FeedEvent) => void;
  onCopyPrompt?: (prompt: string) => void;
  /** Bumped after each Going write this session; open goer lists refetch. */
  goersKey?: number;
}

export function EventCard({
  event,
  profile = null,
  onStatus,
  onCalendar,
  onDeadlineCalendar,
  onCopyPrompt,
  goersKey = 0,
}: EventCardProps) {
  const [breakdownOpen, setBreakdownOpen] = useState(false);
  const [openMenu, setOpenMenu] = useState<"calendar" | "ai" | null>(null);
  const breakdownId = useId();
  const aiContainerRef = useRef<HTMLDivElement>(null);
  const aiTriggerRef = useRef<HTMLButtonElement>(null);
  const calContainerRef = useRef<HTMLDivElement>(null);
  const calTriggerRef = useRef<HTMLButtonElement>(null);
  const bill = billing(event);
  const hasParts = event.scoreSource === "llm" && event.scoreParts !== null;
  const gcalUrl = googleCalendarUrl(event);
  const gcalDeadlineUrl = googleDeadlineCalendarUrl(event);
  const hasCalendar = gcalUrl !== null || gcalDeadlineUrl !== null;
  const closingLabel = closingBadgeLabel(event.applyDeadline, event.timezone);
  const aiPrompt = openMenu === "ai" ? buildAskAiPrompt(event, profile) : null;

  useEffect(() => {
    if (openMenu === null) return;
    const activeContainer = () =>
      openMenu === "ai" ? aiContainerRef.current : calContainerRef.current;
    const onPointerDown = (eventTarget: PointerEvent) => {
      const target = eventTarget.target;
      if (!(target instanceof Node)) return;
      const container = activeContainer();
      if (container !== null && !container.contains(target)) setOpenMenu(null);
    };
    const onFocusIn = (focusEvent: FocusEvent) => {
      const target = focusEvent.target;
      if (!(target instanceof Node)) return;
      const container = activeContainer();
      if (container !== null && !container.contains(target)) setOpenMenu(null);
    };
    const onKeyDown = (keyEvent: KeyboardEvent) => {
      if (keyEvent.key !== "Escape") return;
      const trigger = openMenu === "ai" ? aiTriggerRef.current : calTriggerRef.current;
      setOpenMenu(null);
      trigger?.focus();
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [openMenu]);

  /** WAI-ARIA arrow/Home/End navigation inside an open role="menu" popover. */
  const onMenuKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    const items = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]')];
    if (items.length === 0) return;
    event.preventDefault();
    const index = items.indexOf(document.activeElement as HTMLElement);
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? items.length - 1
          : event.key === "ArrowDown"
            ? index === -1
              ? 0
              : (index + 1) % items.length
            : index <= 0
              ? items.length - 1
              : index - 1;
    items[next]?.focus();
  };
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
              {closingLabel !== null && (
                <span
                  data-testid="closing-soon"
                  className="rounded-pill bg-accent-soft px-2.5 font-semibold leading-7 text-accent-ink"
                >
                  {closingLabel}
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
              {safeHttpUrl(event.url) !== null ? (
                <a
                  href={safeHttpUrl(event.url) ?? undefined}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="decoration-2 hover:underline"
                >
                  {event.title}
                </a>
              ) : (
                <span>{event.title}</span>
              )}
            </h2>
            <p className="text-muted">
              {formatEventDates(event.startsAt, event.endsAt, event.timezone)}
              {event.organiser !== null && <>, by {event.organiser}</>}
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-3 sm:pl-28">
          <div className="flex flex-col items-start gap-1.5">
            {bill === "pencilled" ? (
              <p className="text-muted">
                <span className="font-semibold text-ink">AI score pending</span> — updates
                automatically.
                {event.summary !== null && <> {event.summary}</>}
              </p>
            ) : (
              <p
                className={`animate-rise font-medium text-ink ${bill === "headliner" ? "text-lg" : ""}`}
                data-testid="reason"
              >
                <span className="sr-only">Why it fits you: </span>
                {event.reason}
              </p>
            )}
            <div className="relative flex flex-wrap items-center gap-x-4 gap-y-1 sm:static">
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
              <div ref={aiContainerRef} onKeyDown={onMenuKeyDown} className="sm:relative">
                <button
                  ref={aiTriggerRef}
                  type="button"
                  aria-haspopup="menu"
                  aria-expanded={openMenu === "ai"}
                  onClick={() => {
                    setOpenMenu((current) => (current === "ai" ? null : "ai"));
                  }}
                  className="inline-flex min-h-10 items-center gap-1.5 text-muted underline decoration-line underline-offset-4 transition-colors duration-150 hover:text-ink hover:decoration-ink"
                >
                  <SparkleIcon className="size-4" />
                  <span>Ask AI</span>
                  <ChevronIcon open={openMenu === "ai"} />
                </button>
                {openMenu === "ai" && aiPrompt !== null && (
                  <div
                    role="menu"
                    aria-label={`Ask AI about ${event.title}`}
                    data-testid="ask-ai-menu"
                    className={`${menuPanelClass} left-0 w-72 max-w-[calc(100vw-2rem)] origin-top-left`}
                  >
                    <a
                      role="menuitem"
                      href={chatGptUrl(aiPrompt)}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => {
                        setOpenMenu(null);
                      }}
                      className={menuItemClass}
                    >
                      <ExternalIcon className="size-4 shrink-0 text-muted" />
                      <span>Open in ChatGPT</span>
                    </a>
                    <a
                      role="menuitem"
                      href={claudeUrl(aiPrompt)}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => {
                        setOpenMenu(null);
                      }}
                      className={menuItemClass}
                    >
                      <ExternalIcon className="size-4 shrink-0 text-muted" />
                      <span>Open in Claude</span>
                    </a>
                    <button
                      role="menuitem"
                      type="button"
                      onClick={() => {
                        setOpenMenu(null);
                        aiTriggerRef.current?.focus();
                        onCopyPrompt?.(aiPrompt);
                      }}
                      className={menuItemClass}
                    >
                      <CopyIcon className="size-4 shrink-0 text-muted" />
                      <span>Copy prompt (Gemini / any AI)</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
            {breakdownOpen && event.scoreParts !== null && (
              <ScoreBreakdown
                id={breakdownId}
                parts={event.scoreParts}
                score={event.score}
                tier={event.tier}
                travelSupport={event.travelSupport}
                partTime={isPartTimeRole(event.type, [event.title, event.summary])}
              />
            )}
          </div>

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
          <div ref={calContainerRef} onKeyDown={onMenuKeyDown} className="relative">
            <ActionButton
              buttonRef={calTriggerRef}
              label="Calendar"
              ariaLabel="Add to calendar"
              ariaHaspopup="menu"
              ariaExpanded={openMenu === "calendar"}
              disabled={!hasCalendar}
              onClick={() => {
                setOpenMenu((current) => (current === "calendar" ? null : "calendar"));
              }}
            >
              <CalendarIcon />
            </ActionButton>
            {openMenu === "calendar" && hasCalendar && (
              <div
                role="menu"
                aria-label={`Add ${event.title} to calendar`}
                data-testid="calendar-menu"
                className={`${menuPanelClass} right-0 w-64 origin-top-right sm:left-0 sm:right-auto sm:origin-top-left`}
              >
                {gcalUrl !== null && (
                  <>
                    <a
                      role="menuitem"
                      href={gcalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => {
                        setOpenMenu(null);
                      }}
                      className={menuItemClass}
                    >
                      <ExternalIcon className="size-4 shrink-0 text-muted" />
                      <span>Google Calendar</span>
                    </a>
                    <button
                      role="menuitem"
                      type="button"
                      onClick={() => {
                        setOpenMenu(null);
                        calTriggerRef.current?.focus();
                        onCalendar(event);
                      }}
                      className={menuItemClass}
                    >
                      <DownloadIcon className="size-4 shrink-0 text-muted" />
                      <span>Apple / Outlook (.ics)</span>
                    </button>
                  </>
                )}
                {gcalUrl !== null && gcalDeadlineUrl !== null && (
                  <hr className="my-1 border-ink/15" />
                )}
                {gcalDeadlineUrl !== null && (
                  <>
                    <a
                      role="menuitem"
                      href={gcalDeadlineUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => {
                        setOpenMenu(null);
                      }}
                      className={menuItemClass}
                    >
                      <ExternalIcon className="size-4 shrink-0 text-muted" />
                      <span>Deadline → Google Calendar</span>
                    </a>
                    <button
                      role="menuitem"
                      type="button"
                      onClick={() => {
                        setOpenMenu(null);
                        calTriggerRef.current?.focus();
                        onDeadlineCalendar?.(event);
                      }}
                      className={menuItemClass}
                    >
                      <DownloadIcon className="size-4 shrink-0 text-muted" />
                      <span>Deadline (.ics)</span>
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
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
        <div className="h-12 w-16 shrink-0 skeleton rounded-control sm:w-24" />
        <div className="flex flex-1 flex-col gap-2.5 pt-1">
          <div className="h-4 w-1/3 skeleton rounded-pill" />
          <div className="h-7 w-4/5 skeleton rounded-control" />
          <div className="h-4 w-1/2 skeleton rounded-pill" />
        </div>
      </div>
      <div className="h-12 skeleton rounded-control sm:ml-28" />
    </li>
  );
}
