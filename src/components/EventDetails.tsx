import { registrationLabels } from "../shared/api.ts";
import { lineOf } from "../lib/lines.ts";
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
import { formatDay, formatEventDates, safeHttpUrl } from "../lib/format.ts";
import { googleCalendarUrl, googleDeadlineCalendarUrl } from "../lib/ics.ts";
import { isPartTimeRole } from "../shared/part-time.ts";
import { hasTravelFunding } from "../shared/travel.ts";
import { finishReason } from "../shared/reason.ts";
import type { FeedEvent, Goer, GoersResponse, ScoreParts, UserEventStatus } from "../shared/api.ts";
import { ScoreNumeral } from "./EventCard.tsx";
import { ACCESS_LABEL, billing, closingBadgeLabel, typeAndPlace } from "../lib/ticket.ts";
import {
  BookmarkIcon,
  CalendarIcon,
  CloseIcon,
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

const PART_LABELS: { key: Exclude<keyof ScoreParts, "eligible">; label: string; max: number }[] = [
  { key: "fit", label: "Topic fit", max: 3 },
  { key: "payoff", label: "Payoff", max: 3 },
  { key: "handsOn", label: "Hands-on", max: 2 },
  { key: "logistics", label: "Getting there", max: 2 },
];

function ScoreBreakdown({
  parts,
  score,
  tier,
  travelSupport,
  partTime,
}: {
  parts: ScoreParts;
  score: number;
  tier: FeedEvent["tier"];
  travelSupport: string | null;
  partTime: boolean;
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
    <div data-testid="score-breakdown" className="flex flex-col gap-3">
      <dl className="flex flex-col gap-2">
        {PART_LABELS.map(({ key, label, max }) => (
          <div key={key} className="grid grid-cols-[7.5rem_1fr_auto] items-center gap-3">
            <dt className="text-dim">{label}</dt>
            {/* A row of pips per point: filled for points scored. */}
            <span aria-hidden="true" className="flex gap-1">
              {Array.from({ length: max }, (_, index) => (
                <span
                  key={index}
                  className={`h-2.5 flex-1 ${index < parts[key] ? "bg-fg" : "bg-rule"}`}
                />
              ))}
            </span>
            <dd className="font-semibold tabular-nums text-fg">
              {parts[key]}/{max}
            </dd>
          </div>
        ))}
      </dl>
      {capNote !== null && <p className="text-dim">{capNote}</p>}
    </div>
  );
}

const menuPanelClass =
  "absolute bottom-full z-20 mb-1.5 flex animate-pop flex-col rounded-control border border-fg/20 bg-surface p-1.5 shadow-toast";
const menuItemClass =
  "flex min-h-11 w-full items-center gap-2.5 rounded-control px-3 text-left font-medium text-fg transition-colors duration-150 hover:bg-fg/5 active:scale-97";

/** "N going" (opted-in goers only); tapping it lists their names and social links. */
function WhosGoing({
  eventId,
  count,
  refreshKey,
}: {
  eventId: number;
  count: number;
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
        className="inline-flex min-h-10 items-center gap-1.5 self-start rounded-pill border border-fg/25 bg-surface px-3 font-medium transition-[border-color,scale] duration-150 ease-out hover:border-fg active:scale-97"
      >
        <PeopleIcon className="size-4 text-dim" />
        <span>{count} going</span>
        <ChevronIcon open={open} />
      </button>
      {open && (
        <div id={listId} className="animate-rise">
          {goers === null ? (
            <p className="text-dim">Loading who's going…</p>
          ) : goers === "error" ? (
            <p className="text-dim">Couldn't load who's going.</p>
          ) : goers.length === 0 ? (
            <p className="text-dim">No one has shared that they're going yet.</p>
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
                        className="font-medium underline underline-offset-4 hover:text-fg-soft"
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

function PanelButton({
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
      ? "border-fg bg-accent text-ink hover:bg-accent/80"
      : "border-fg bg-fg text-ground hover:bg-fg-soft"
    : danger
      ? "border-danger/30 text-danger hover:bg-danger/10"
      : "border-fg/20 text-fg hover:border-fg";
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
      className={`flex min-h-14 w-full flex-col items-center justify-center gap-0.5 rounded-control border bg-surface px-1 font-medium [&>svg]:shrink-0 transition-[color,background-color,border-color,scale] duration-150 ease-out active:scale-97 disabled:cursor-not-allowed disabled:opacity-35 ${tone}`}
    >
      {children}
      <span>{label}</span>
    </button>
  );
}

export interface EventDetailsProps {
  event: FeedEvent | null;
  profile?: AskAiProfile | null;
  onClose: () => void;
  onStatus: (event: FeedEvent, status: UserEventStatus | null) => void;
  onCalendar: (event: FeedEvent) => void;
  onDeadlineCalendar: (event: FeedEvent) => void;
  onCopyPrompt: (prompt: string) => void;
  /** Bumped after each Going write this session; an open goer list refetches. */
  goersKey: number;
  /** Where focus goes on close when the ticket that opened the panel has left the wall. */
  onFocusFallback: () => void;
  /** Rendered inside the dialog, so toasts sit above the modal backdrop while it is open. */
  children?: ReactNode;
}

/**
 * Everything about one opportunity, opened from its ticket: a drawer on wide screens, a bottom
 * sheet on phones. A native modal dialog, so focus stays inside and Escape closes it.
 */
export function EventDetails({
  event,
  profile = null,
  onClose,
  onStatus,
  onCalendar,
  onDeadlineCalendar,
  onCopyPrompt,
  goersKey,
  onFocusFallback,
  children,
}: EventDetailsProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const open = event !== null;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog === null) return;
    if (open && !dialog.open) {
      opener.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      dialog.showModal();
    }
    if (!open && dialog.open) {
      dialog.close();
      // The dialog hands focus back to its opener; if that ticket was dismissed, go to the heading.
      if (opener.current?.isConnected !== true) onFocusFallback();
      opener.current = null;
    }
  }, [open, onFocusFallback]);

  return (
    <dialog
      ref={dialogRef}
      className="details-panel"
      aria-labelledby="details-title"
      data-testid="event-details"
      onCancel={(cancelEvent) => {
        cancelEvent.preventDefault();
        onClose();
      }}
      onClick={(clickEvent) => {
        // A click on the backdrop lands on the dialog itself: close.
        if (clickEvent.target === clickEvent.currentTarget) onClose();
      }}
    >
      {event !== null && (
        <DetailsBody
          key={event.id}
          event={event}
          profile={profile}
          onClose={onClose}
          onStatus={onStatus}
          onCalendar={onCalendar}
          onDeadlineCalendar={onDeadlineCalendar}
          onCopyPrompt={onCopyPrompt}
          goersKey={goersKey}
          onFocusFallback={onFocusFallback}
        />
      )}
      {open && children}
    </dialog>
  );
}

function DetailsBody({
  event,
  profile,
  onClose,
  onStatus,
  onCalendar,
  onDeadlineCalendar,
  onCopyPrompt,
  goersKey,
}: Omit<EventDetailsProps, "event" | "children"> & { event: FeedEvent }) {
  const [openMenu, setOpenMenu] = useState<"calendar" | "ai" | null>(null);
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
  const aiPrompt = openMenu === "ai" ? buildAskAiPrompt(event, profile ?? null) : null;
  const href = safeHttpUrl(event.url);
  const { type, where } = typeAndPlace(event);

  useEffect(() => {
    if (openMenu === null) return;
    const activeContainer = () =>
      openMenu === "ai" ? aiContainerRef.current : calContainerRef.current;
    const onPointerDown = (pointer: PointerEvent) => {
      const target = pointer.target;
      if (!(target instanceof Node)) return;
      const container = activeContainer();
      if (container !== null && !container.contains(target)) setOpenMenu(null);
    };
    const onFocusIn = (focus: FocusEvent) => {
      const target = focus.target;
      if (!(target instanceof Node)) return;
      const container = activeContainer();
      if (container !== null && !container.contains(target)) setOpenMenu(null);
    };
    // Escape closes the open menu first; the dialog's own Escape waits for the next press.
    const onKeyDown = (key: KeyboardEvent) => {
      if (key.key !== "Escape") return;
      key.preventDefault();
      key.stopPropagation();
      const trigger = openMenu === "ai" ? aiTriggerRef.current : calTriggerRef.current;
      setOpenMenu(null);
      trigger?.focus();
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [openMenu]);

  /** WAI-ARIA arrow/Home/End navigation inside an open role="menu" popover. */
  const onMenuKeyDown = (keyEvent: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(keyEvent.key)) return;
    const items = [...keyEvent.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]')];
    if (items.length === 0) return;
    keyEvent.preventDefault();
    const index = items.indexOf(document.activeElement as HTMLElement);
    const next =
      keyEvent.key === "Home"
        ? 0
        : keyEvent.key === "End"
          ? items.length - 1
          : keyEvent.key === "ArrowDown"
            ? index === -1
              ? 0
              : (index + 1) % items.length
            : index <= 0
              ? items.length - 1
              : index - 1;
    items[next]?.focus();
  };
  const toggle = (status: UserEventStatus) => {
    onStatus(event, event.status === status ? null : status);
  };

  const facts: { label: string; value: string }[] = [];
  if (event.accessType !== null) {
    const parts: string[] = [ACCESS_LABEL[event.accessType]];
    if (event.applyDeadline !== null)
      parts.push(`apply by ${formatDay(event.applyDeadline, event.timezone)}`);
    if (event.resultsDate !== null)
      parts.push(`results ${formatDay(event.resultsDate, event.timezone)}`);
    facts.push({ label: "Access", value: parts.join(", ") });
  } else if (event.applyDeadline !== null) {
    facts.push({ label: "Apply by", value: formatDay(event.applyDeadline, event.timezone) });
  }
  if (event.prizes !== null) facts.push({ label: "Prizes", value: event.prizes });
  if (event.travelSupport !== null)
    facts.push({ label: "Travel support", value: event.travelSupport });
  if (event.selectivity !== null) facts.push({ label: "Selectivity", value: event.selectivity });
  if (event.cost !== null) facts.push({ label: "Cost", value: event.cost });

  return (
    <div className="flex h-full flex-col">
      <header className="flex items-start gap-3 border-b border-fg/10 px-5 pb-4 pt-5 sm:gap-4 sm:px-7 sm:pb-5 sm:pt-7">
        <div
          role="img"
          aria-label={
            bill === "pencilled" ? "AI score pending" : `Score ${String(event.score)} out of 10`
          }
          className={`grid size-16 shrink-0 place-items-center text-ink sm:size-20 ${bill === "headliner" ? "bg-accent" : "bg-ink/8"}`}
        >
          <ScoreNumeral event={event} className="text-[3.5rem] sm:text-[4.5rem]" />
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <p className="flex items-center gap-2 text-dim">
            <span
              aria-hidden="true"
              className={`h-[0.7em] w-1.5 shrink-0 ${lineOf(event.type).dot}`}
            />
            <span>
              <span className="font-semibold text-fg">{type}</span>
              {where}
            </span>
          </p>
          <h2
            id="details-title"
            className="type-display break-words text-display-lg sm:text-[2.75rem]"
          >
            {event.title}
          </h2>
          <p className="text-dim">
            {formatEventDates(event.startsAt, event.endsAt, event.timezone)}
            {event.organiser !== null && <>, by {event.organiser}</>}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close details"
          className="-mr-2 -mt-1 inline-flex size-11 shrink-0 items-center justify-center rounded-control text-dim transition-[color,background-color,scale] duration-150 ease-out hover:bg-fg/5 hover:text-fg active:scale-97"
        >
          <CloseIcon />
        </button>
      </header>

      <div className="flex flex-1 flex-col gap-7 overflow-y-auto px-5 py-6 sm:px-7">
        {(closingLabel !== null ||
          event.addedByMe ||
          (event.scoreSource === "llm" && event.scoreParts?.eligible === false)) && (
          <p className="flex flex-wrap gap-1.5">
            {event.scoreSource === "llm" && event.scoreParts?.eligible === false && (
              <span className="border-2 border-danger px-2.5 font-semibold leading-7 text-danger">
                Not eligible
              </span>
            )}
            {event.addedByMe && (
              <span className="bg-fg px-2.5 font-semibold leading-7 text-ground">Added by you</span>
            )}
            {closingLabel !== null && (
              <span className="bg-accent px-2.5 font-semibold leading-7 text-ink">
                {closingLabel}
              </span>
            )}
          </p>
        )}

        <section className="flex flex-col gap-2" aria-labelledby="details-why">
          <h3 id="details-why" className="type-display text-display-md">
            Why it fits you
          </h3>
          {bill === "pencilled" ? (
            <p className="text-dim">
              <span className="font-semibold text-fg">AI score pending</span>, updates
              automatically.
            </p>
          ) : (
            <p className="text-lg font-medium text-fg">
              {event.reason === null ? null : finishReason(event.reason)}
            </p>
          )}
          {hasParts && event.scoreParts !== null && (
            <div className="mt-2">
              <ScoreBreakdown
                parts={event.scoreParts}
                score={event.score}
                tier={event.tier}
                travelSupport={event.travelSupport}
                partTime={isPartTimeRole(event.type, [event.title, event.summary])}
              />
            </div>
          )}
        </section>

        {event.summary !== null && (
          <section className="flex flex-col gap-2" aria-labelledby="details-about">
            <h3 id="details-about" className="type-display text-display-md">
              About
            </h3>
            <p className="text-fg">{event.summary}</p>
          </section>
        )}

        {facts.length > 0 && (
          <dl className="flex flex-col divide-y divide-fg/10 border-y border-fg/10">
            {facts.map((fact) => (
              <div key={fact.label} className="grid grid-cols-[8rem_1fr] gap-3 py-2.5">
                <dt className="text-dim">{fact.label}</dt>
                <dd className="min-w-0 break-words">{fact.value}</dd>
              </div>
            ))}
          </dl>
        )}

        {event.goingCount > 0 && (
          <WhosGoing eventId={event.id} count={event.goingCount} refreshKey={goersKey} />
        )}

        {event.unverifiedFields.length > 0 && (
          <p className="flex items-start gap-1.5 text-dim" data-testid="unverified">
            <WarningIcon className="mt-1 size-4 shrink-0 text-danger" />
            <span>
              <span className="font-semibold text-danger">Unverified:</span>{" "}
              {event.unverifiedFields.join(", ")}. Check the event page.
            </span>
          </p>
        )}
        {event.status !== "dismissed" && (
          <button
            type="button"
            onClick={() => {
              onStatus(event, "dismissed");
              onClose();
            }}
            className="mt-auto inline-flex min-h-11 items-center gap-2 self-start rounded-control px-3 font-medium text-dim transition-[color,background-color,scale] duration-150 ease-out -ml-3 hover:bg-fg/5 hover:text-fg active:scale-97"
          >
            <DismissIcon />
            <span>Dismiss, not for me</span>
          </button>
        )}
      </div>

      <footer className="flex flex-col gap-2 border-t border-fg/10 bg-surface px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4 sm:px-7">
        {event.registration && (
          <p className="font-semibold text-accent-text">{registrationLabels[event.registration]}</p>
        )}
        {href !== null && (
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-control bg-fg px-6 font-semibold text-ground transition-[background-color,scale] duration-150 ease-out hover:bg-fg-soft active:scale-97"
          >
            <span>Open event page</span>
            <ExternalIcon />
          </a>
        )}
        {event.status === "dismissed" ? (
          <div className="grid grid-cols-2 gap-2" role="group" aria-label="Actions">
            <PanelButton
              label="Restore"
              onClick={() => {
                onStatus(event, null);
              }}
            >
              <RestoreIcon />
            </PanelButton>
            <PanelButton
              label="Remove"
              ariaLabel="Remove permanently"
              danger
              onClick={() => {
                onStatus(event, "hidden");
                onClose();
              }}
            >
              <TrashIcon />
            </PanelButton>
          </div>
        ) : (
          <div className="grid grid-cols-4 gap-2" role="group" aria-label="Actions">
            <PanelButton
              label={event.status === "saved" ? "Saved" : "Save"}
              pressed={event.status === "saved"}
              onClick={() => {
                toggle("saved");
              }}
            >
              <BookmarkIcon filled={event.status === "saved"} />
            </PanelButton>
            <PanelButton
              label="Going"
              accent
              pressed={event.status === "going"}
              onClick={() => {
                toggle("going");
              }}
            >
              <GoingIcon filled={event.status === "going"} />
            </PanelButton>
            <div ref={calContainerRef} onKeyDown={onMenuKeyDown} className="relative">
              <PanelButton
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
              </PanelButton>
              {openMenu === "calendar" && hasCalendar && (
                <div
                  role="menu"
                  aria-label={`Add ${event.title} to calendar`}
                  data-testid="calendar-menu"
                  className={`${menuPanelClass} right-0 w-64 origin-bottom-right`}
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
                        <ExternalIcon className="size-4 shrink-0 text-dim" />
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
                        <DownloadIcon className="size-4 shrink-0 text-dim" />
                        <span>Apple / Outlook (.ics)</span>
                      </button>
                    </>
                  )}
                  {gcalUrl !== null && gcalDeadlineUrl !== null && (
                    <hr className="my-1 border-fg/15" />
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
                        <ExternalIcon className="size-4 shrink-0 text-dim" />
                        <span>Deadline → Google Calendar</span>
                      </a>
                      <button
                        role="menuitem"
                        type="button"
                        onClick={() => {
                          setOpenMenu(null);
                          calTriggerRef.current?.focus();
                          onDeadlineCalendar(event);
                        }}
                        className={menuItemClass}
                      >
                        <DownloadIcon className="size-4 shrink-0 text-dim" />
                        <span>Deadline (.ics)</span>
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
            <div ref={aiContainerRef} onKeyDown={onMenuKeyDown} className="relative">
              <PanelButton
                buttonRef={aiTriggerRef}
                label="Ask AI"
                ariaHaspopup="menu"
                ariaExpanded={openMenu === "ai"}
                onClick={() => {
                  setOpenMenu((current) => (current === "ai" ? null : "ai"));
                }}
              >
                <SparkleIcon className="size-5" />
              </PanelButton>
              {openMenu === "ai" && aiPrompt !== null && (
                <div
                  role="menu"
                  aria-label={`Ask AI about ${event.title}`}
                  data-testid="ask-ai-menu"
                  className={`${menuPanelClass} right-0 w-72 max-w-[calc(100vw-2rem)] origin-bottom-right`}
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
                    <ExternalIcon className="size-4 shrink-0 text-dim" />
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
                    <ExternalIcon className="size-4 shrink-0 text-dim" />
                    <span>Open in Claude</span>
                  </a>
                  <button
                    role="menuitem"
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      aiTriggerRef.current?.focus();
                      onCopyPrompt(aiPrompt);
                    }}
                    className={menuItemClass}
                  >
                    <CopyIcon className="size-4 shrink-0 text-dim" />
                    <span>Copy prompt (Gemini / any AI)</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </footer>
    </div>
  );
}
