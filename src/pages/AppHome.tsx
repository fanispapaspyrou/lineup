import { InstallApp } from "../components/InstallApp.tsx";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, Navigate, useSearchParams } from "react-router";
import { AddByLink } from "../components/AddByLink.tsx";
import { EventCard, EventCardSkeleton } from "../components/EventCard.tsx";
import { FeedFilters } from "../components/FeedFilters.tsx";
import { Button, Masthead, mastLinkClass } from "../components/ui.tsx";
import { api } from "../lib/api.ts";
import { auth } from "../lib/auth.ts";
import {
  hasRefinements,
  paramsFromQuery,
  queryFromParams,
  VIEWS,
  type FeedQuery,
  type FeedView,
} from "../lib/feed-query.ts";
import { downloadIcs } from "../lib/ics.ts";
import { useFlip } from "../lib/use-flip.ts";
import { useSession } from "../lib/session-context.ts";
import type {
  EventStatusResponse,
  FeedEvent,
  FeedResponse,
  MeResponse,
  UserEventStatus,
} from "../shared/api.ts";

/** Whether an event still belongs in the list after its status changes. */
function belongs(view: FeedView, status: UserEventStatus | null): boolean {
  return view === "all" ? status !== "dismissed" : status === view;
}

type Load =
  | { state: "loading" }
  | { state: "error" }
  | { state: "ready"; events: FeedEvent[]; refreshing: boolean };

interface Toast {
  id: number;
  message: string;
  action?: { label: string; run: () => void };
}

const EMPTY_COPY: Record<FeedView, { title: string; body: string }> = {
  all: {
    title: "Nothing matches yet",
    body: "New events land every morning. Widening your formats or interests shows more now.",
  },
  saved: { title: "Nothing saved yet", body: "Tap Save on an event to keep it here." },
  going: {
    title: "Nothing marked Going",
    body: "Mark an event as Going and it shows up here, ready for your calendar.",
  },
  dismissed: {
    title: "Nothing dismissed",
    body: "Events you dismiss land here, so you can bring them back.",
  },
};

export function AppHome() {
  const session = useSession();
  const [searchParams, setSearchParams] = useSearchParams();
  const query = queryFromParams(searchParams);
  const queryKey = paramsFromQuery(query).toString();
  const [onboarded, setOnboarded] = useState<boolean | null>(null);
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [scoring, setScoring] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const [toastPaused, setToastPaused] = useState(false);
  // Bumped by "Try again" to rerun the loading effects (and the scoring that follows).
  const [attempt, setAttempt] = useState(0);
  const scoredOnce = useRef(false);
  const latestRequest = useRef(0);
  // The current filters, for refetches started by older closures (scoring, undo).
  const currentKey = useRef(queryKey);
  // Statuses this session has set: they win over any feed response that raced the write.
  const statusOverrides = useRef(new Map<number, UserEventStatus | null>());
  // Writes per event run one after another, so the last tap is the one the server keeps.
  const statusQueue = useRef(new Map<number, Promise<unknown>>());
  // Where focus goes after the focused card leaves the list.
  const focusAfter = useRef<number | "heading" | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  // Whether this user's Going counts in "N going" (their Who's Going setting).
  const showGoing = useRef(false);
  // The event just added by link: pinned to the top for this session, then scrolled to.
  const [pinnedId, setPinnedId] = useState<number | null>(null);
  const revealPinned = useRef(false);
  // Bumped when a Going write lands, so open "N going" lists refetch.
  const [goingWrites, setGoingWrites] = useState(0);

  const listRef = useFlip<HTMLOListElement>(
    load.state === "ready" ? load.events.map((event) => event.id).join(",") : "",
  );

  const showToast = useCallback((message: string, action?: Toast["action"]) => {
    setToast({ id: Date.now(), message, ...(action === undefined ? {} : { action }) });
  }, []);

  // Hovering or focusing the toast holds it, so Undo stays reachable by keyboard.
  useEffect(() => {
    if (toast === null || toastPaused) return;
    const timer = setTimeout(() => {
      setToast((current) => (current?.id === toast.id ? null : current));
    }, 8000);
    return () => {
      clearTimeout(timer);
    };
  }, [toast, toastPaused]);

  useEffect(() => {
    const target = focusAfter.current;
    if (target === null) return;
    focusAfter.current = null;
    // Only when the activated button vanished; never steal focus that is somewhere real.
    if (document.activeElement !== null && document.activeElement !== document.body) return;
    const next =
      target === "heading"
        ? headingRef.current
        : document.querySelector<HTMLElement>(`[data-event-id="${String(target)}"] h2 a`);
    (next ?? headingRef.current)?.focus();
  }, [load]);

  /** The list as this session last set it: overrides applied, cards that left the view removed. */
  const withOverrides = useCallback((events: FeedEvent[], view: FeedView): FeedEvent[] => {
    const overrides = statusOverrides.current;
    return events
      .map((event) => {
        const status = overrides.get(event.id);
        if (status === undefined) return event;
        // The server's count reflects its status; move it with the one this session set.
        const going = showGoing.current
          ? Number(status === "going") - Number(event.status === "going")
          : 0;
        return { ...event, status, goingCount: Math.max(0, event.goingCount + going) };
      })
      .filter((event) => !overrides.has(event.id) || belongs(view, event.status));
  }, []);

  /** Loads the feed for the current filters; responses from older requests are dropped. */
  const fetchFeed = useCallback(async (): Promise<FeedResponse | null> => {
    const request = ++latestRequest.current;
    const key = currentKey.current;
    const view = queryFromParams(new URLSearchParams(key)).view;
    setLoad((current) => (current.state === "ready" ? { ...current, refreshing: true } : current));
    try {
      const feed = await api<FeedResponse>(`/feed${key === "" ? "" : `?${key}`}`);
      if (request !== latestRequest.current) return null;
      setLoad({ state: "ready", events: withOverrides(feed.events, view), refreshing: false });
      return feed;
    } catch (error) {
      // An old list under new filters would be wrong: show the error with its retry instead.
      if (request === latestRequest.current) setLoad({ state: "error" });
      throw error;
    }
  }, [withOverrides]);

  // Declared before the feed effect, so it runs first when the filters change.
  useEffect(() => {
    currentKey.current = queryKey;
  }, [queryKey]);

  // Who is this, and have they onboarded?
  useEffect(() => {
    if (session.status !== "signed-in") return;
    const run = { active: true };
    void api<MeResponse>("/me")
      .then((me) => {
        if (!run.active) return;
        showGoing.current = me.profile?.showGoing === true;
        setOnboarded(me.profile !== null);
      })
      .catch(() => {
        if (run.active) setLoad({ state: "error" });
      });
    return () => {
      run.active = false;
    };
  }, [session.status, attempt]);

  // The feed for the current filters. The first successful load also starts background scoring.
  useEffect(() => {
    if (onboarded !== true) return;
    const run = { active: true };
    const alive = () => run.active;
    void (async () => {
      try {
        const feed = await fetchFeed();
        if (feed === null || !feed.scoringPending || scoredOnce.current || !alive()) return;
        scoredOnce.current = true;
        setScoring(true);
        try {
          await api("/score", { method: "POST" });
          await fetchFeed();
        } catch {
          // Quick matches stay; the next visit retries quietly.
        } finally {
          setScoring(false);
        }
      } catch {
        // fetchFeed set the error state.
      }
    })();
    return () => {
      run.active = false;
    };
  }, [onboarded, queryKey, attempt, fetchFeed]);

  const changeQuery = (next: FeedQuery) => {
    setSearchParams(paramsFromQuery(next), { replace: true });
  };

  /** Queues the write behind any earlier one for the same event. */
  const sendStatus = useCallback((eventId: number, status: UserEventStatus | null) => {
    const queue = statusQueue.current;
    const write = (queue.get(eventId) ?? Promise.resolve()).then(() =>
      api<EventStatusResponse>(`/events/${String(eventId)}/status`, {
        method: "POST",
        body: JSON.stringify({ status }),
      }),
    );
    queue.set(
      eventId,
      write.catch(() => undefined),
    );
    return write;
  }, []);

  const setStatus = (
    event: FeedEvent,
    status: UserEventStatus | null,
    { undo = false }: { undo?: boolean } = {},
  ) => {
    const view = query.view;
    const overrides = statusOverrides.current;
    const hadOverride = overrides.has(event.id);
    const previousOverride = overrides.get(event.id);
    overrides.set(event.id, status);
    if (load.state === "ready" && !belongs(view, status)) {
      const index = load.events.findIndex((item) => item.id === event.id);
      if (index !== -1)
        focusAfter.current = load.events[index + 1]?.id ?? load.events[index - 1]?.id ?? "heading";
    }
    setLoad((current) =>
      current.state === "ready"
        ? { ...current, events: withOverrides(current.events, view) }
        : current,
    );
    sendStatus(event.id, status)
      .then(() => {
        if (status === "going" || event.status === "going") setGoingWrites((count) => count + 1);
        if (undo) {
          // The card left the list earlier; fetch it back into place and give it focus, since
          // the Undo button that had focus is gone.
          void fetchFeed()
            .then(() => {
              requestAnimationFrame(() => {
                if (document.activeElement !== null && document.activeElement !== document.body)
                  return;
                document
                  .querySelector<HTMLElement>(`[data-event-id="${String(event.id)}"] h2 a`)
                  ?.focus();
              });
            })
            .catch(() => undefined);
        } else if (status === "dismissed") {
          showToast(`Dismissed “${event.title}”`, {
            label: "Undo",
            run: () => {
              setStatus({ ...event, status }, event.status, { undo: true });
            },
          });
        } else if (!belongs(view, status)) {
          showToast(
            status === null
              ? "Removed from this list"
              : `Moved to ${status === "going" ? "Going" : "Saved"}`,
          );
        }
      })
      .catch(() => {
        // Roll back only this card, and only if no later tap replaced this status.
        if (overrides.get(event.id) === status) {
          if (hadOverride) overrides.set(event.id, previousOverride ?? null);
          else overrides.delete(event.id);
        }
        showToast(
          undo
            ? "Couldn't undo that. Find it under Dismissed."
            : "Couldn't save that. Check your connection and try again.",
        );
        void fetchFeed().catch(() => undefined);
      });
  };

  const addToCalendar = (event: FeedEvent) => {
    if (!downloadIcs(event)) showToast("This event has no date yet.");
  };

  const addedByLink = (eventId: number, already: boolean) => {
    setPinnedId(eventId);
    revealPinned.current = true;
    statusOverrides.current.delete(eventId);
    showToast(already ? "Already in your lineup" : "Added to your lineup");
    const everything = { view: "all", topOnly: false, type: null, format: null } as const;
    if (hasRefinements(query) || query.view !== "all") changeQuery(everything);
    else void fetchFeed().catch(() => undefined);
  };

  // After an add, bring the pinned card into view once it is in the list.
  useEffect(() => {
    if (!revealPinned.current || pinnedId === null || load.state !== "ready") return;
    const card = document.querySelector<HTMLElement>(`[data-event-id="${String(pinnedId)}"]`);
    if (card === null) return;
    revealPinned.current = false;
    card.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [load, pinnedId]);

  const retry = () => {
    setLoad({ state: "loading" });
    setAttempt((count) => count + 1);
  };

  if (session.status === "signed-out") return <Navigate to="/signin" replace />;
  if (onboarded === false) return <Navigate to="/onboarding" replace />;

  const count = load.state === "ready" ? load.events.length : 0;
  const shown =
    load.state !== "ready" || pinnedId === null
      ? load.state === "ready"
        ? load.events
        : []
      : [
          ...load.events.filter((event) => event.id === pinnedId),
          ...load.events.filter((event) => event.id !== pinnedId),
        ];
  const viewLabel = VIEWS.find((view) => view.value === query.view)?.label ?? "";
  const statusLine = scoring
    ? "Scoring events for you…"
    : load.state === "ready"
      ? query.view === "all"
        ? `${String(count)} ${count === 1 ? "event" : "events"}, best match first`
        : `${String(count)} ${viewLabel.toLowerCase()}`
      : "";

  return (
    <div className="min-h-dvh">
      <Masthead to="/app">
        <InstallApp className={mastLinkClass} />
        <Link to="/onboarding" className={mastLinkClass}>
          Profile
        </Link>
        <button
          type="button"
          onClick={() => void auth.signOut()}
          className={`${mastLinkClass} text-muted-on-ink hover:text-paper`}
        >
          Sign out
        </button>
      </Masthead>

      <main className="mx-auto w-full max-w-3xl px-4 pb-28 sm:px-6 lg:grid lg:max-w-6xl lg:grid-cols-[22rem_minmax(0,1fr)] lg:gap-16">
        <div className="flex flex-col gap-4 pb-2 pt-5 sm:gap-7 sm:pt-8 lg:sticky lg:top-0 lg:max-h-dvh lg:self-start lg:overflow-y-auto lg:pb-10 lg:pt-12">
          <div className="flex flex-col gap-1">
            <h1
              ref={headingRef}
              tabIndex={-1}
              className="font-bill text-bill-lg outline-none sm:text-bill-xl"
            >
              Your lineup
            </h1>
            <p
              className="flex min-h-6 items-center gap-2 text-muted"
              role="status"
              aria-live="polite"
            >
              {scoring && (
                <span aria-hidden="true" className="relative flex size-2.5">
                  <span className="absolute inline-flex size-full animate-ping rounded-pill bg-accent opacity-60" />
                  <span className="relative inline-flex size-2.5 rounded-pill bg-accent" />
                </span>
              )}
              {statusLine}
            </p>
          </div>

          <AddByLink onAdded={addedByLink} />

          <FeedFilters query={query} onChange={changeQuery} />
        </div>

        <section aria-label="Lineup" className="pt-2 lg:pt-12">
          {load.state === "loading" && (
            <ol className="flex flex-col" aria-label="Loading your lineup" aria-busy="true">
              <EventCardSkeleton />
              <EventCardSkeleton />
              <EventCardSkeleton />
            </ol>
          )}

          {load.state === "error" && (
            <div
              role="alert"
              className="flex flex-col items-start gap-4 border-t-2 border-ink pt-6"
            >
              <div className="flex flex-col gap-1">
                <h2 className="font-bill text-bill-md">Couldn't load your lineup</h2>
                <p className="text-muted">Check your connection, then try again.</p>
              </div>
              <Button variant="ghost" onClick={retry}>
                Try again
              </Button>
            </div>
          )}

          {load.state === "ready" && load.events.length === 0 && (
            <div className="flex flex-col items-start gap-4 border-t-2 border-ink pt-6">
              {hasRefinements(query) ? (
                <>
                  <div className="flex flex-col gap-1">
                    <h2 className="font-bill text-bill-md">Nothing matches these filters</h2>
                    <p className="text-muted">Try fewer filters, or clear them all.</p>
                  </div>
                  <Button
                    variant="ghost"
                    onClick={() => {
                      changeQuery({ view: query.view, topOnly: false, type: null, format: null });
                    }}
                  >
                    Clear filters
                  </Button>
                </>
              ) : (
                <>
                  <div className="flex flex-col gap-1">
                    <h2 className="font-bill text-bill-md">{EMPTY_COPY[query.view].title}</h2>
                    <p className="text-muted">{EMPTY_COPY[query.view].body}</p>
                  </div>
                  {query.view === "all" ? (
                    <Link
                      to="/onboarding"
                      className="font-semibold underline decoration-accent decoration-2"
                    >
                      Edit your profile
                    </Link>
                  ) : (
                    <Button
                      variant="ghost"
                      onClick={() => {
                        changeQuery({ ...query, view: "all" });
                      }}
                    >
                      Back to your lineup
                    </Button>
                  )}
                </>
              )}
            </div>
          )}

          {load.state === "ready" && load.events.length > 0 && (
            <ol
              ref={listRef}
              className={`flex flex-col transition-opacity duration-200 ${load.refreshing && !scoring ? "opacity-60" : ""}`}
              aria-label={query.view === "all" ? "Events, best match first" : `${viewLabel} events`}
              aria-busy={load.refreshing}
            >
              {shown.map((event) => (
                <EventCard
                  key={event.id}
                  event={event}
                  onStatus={setStatus}
                  onCalendar={addToCalendar}
                  goersKey={goingWrites}
                />
              ))}
            </ol>
          )}
        </section>
      </main>

      <div
        className="pointer-events-none fixed inset-x-0 bottom-0 flex justify-center px-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
        role="status"
        aria-live="polite"
      >
        {toast !== null && (
          <div
            key={toast.id}
            onMouseEnter={() => {
              setToastPaused(true);
            }}
            onMouseLeave={() => {
              setToastPaused(false);
            }}
            onFocus={() => {
              setToastPaused(true);
            }}
            onBlur={() => {
              setToastPaused(false);
            }}
            className="pointer-events-auto flex w-full max-w-md animate-toast items-center justify-between gap-3 rounded-control bg-ink py-2 pl-4 pr-2 text-paper shadow-toast"
          >
            <span className="min-w-0 truncate py-2">{toast.message}</span>
            {toast.action !== undefined && (
              <button
                type="button"
                onClick={() => {
                  toast.action?.run();
                  setToast(null);
                  setToastPaused(false);
                }}
                className="min-h-10 shrink-0 rounded-control px-3 font-semibold text-accent transition-colors duration-150 hover:bg-ink-soft"
              >
                {toast.action.label}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
