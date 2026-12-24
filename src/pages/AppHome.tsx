import { InstallApp } from "../components/InstallApp.tsx";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router";
import { AddByLink } from "../components/AddByLink.tsx";
import { EventCard, EventCardSkeleton, EventRow } from "../components/EventCard.tsx";
import { EventDetails } from "../components/EventDetails.tsx";
import { FeedFilters } from "../components/FeedFilters.tsx";
import { PosterStage } from "../components/PosterStage.tsx";
import { ChevronIcon } from "../components/icons.tsx";
import {
  Button,
  buttonBase,
  ghostLook,
  inkLook,
  Masthead,
  mastLinkClass,
  pageClass,
} from "../components/ui.tsx";
import { trackOnSuccess } from "../lib/analytics.ts";
import { useRecommendationViews } from "../lib/use-recommendation-views.ts";
import { api, ApiFailure } from "../lib/api.ts";
import { flyIntoCards, type Landing } from "../lib/poster.ts";
import { homeById, isBetaHome } from "../shared/cities.ts";
import { copyPrompt, type AskAiProfile } from "../lib/ask-ai.ts";
import { auth } from "../lib/auth.ts";
import {
  hasRefinements,
  paramsFromQuery,
  queryFromParams,
  VIEWS,
  type FeedFormat,
  type FeedQuery,
  type FeedView,
} from "../lib/feed-query.ts";
import { downloadDeadlineIcs, downloadIcs } from "../lib/ics.ts";
import { useFlip } from "../lib/use-flip.ts";
import { useSession } from "../lib/session-context.ts";
import {
  TOP_CANDIDATES,
  type ClearDismissedResponse,
  type EventStatusResponse,
  type FeedEvent,
  type FeedResponse,
  type MeResponse,
  type PosterTitle,
  type ScoreResponse,
  type ScoringState,
  type UserEventStatus,
} from "../shared/api.ts";

/** The scoring poster's place line: "Athens · Online". */
function posterPlace(profile: AskAiProfile | null): string {
  const home = profile?.cityId == null ? undefined : homeById(profile.cityId);
  const parts = [
    home === undefined ? "Your lineup" : home.countrywide === true ? home.country : home.name,
  ];
  if (profile?.formats.includes("online") === true) parts.push("Online");
  return parts.join(" · ");
}

/** Default "For you" cutoff: strong matches stay up front; lower scores sit behind a toggle. */
const STRONG_MIN_SCORE = 6;
const FEATURED_PAGE = 25;
const LOWER_PAGE = 20;
/** How many of the best matches show as cards; the rest are rows. */
const TOP_PICKS = 3;
const topPicksClass = "grid gap-x-6 gap-y-9 sm:grid-cols-2 lg:grid-cols-3";
const rowsClass = "flex flex-col gap-8 sm:gap-7";

/** Whether an event still belongs in the list after its status changes. */
function belongs(view: FeedView, status: UserEventStatus | null): boolean {
  if (status === "hidden") return false;
  return view === "all" ? status !== "dismissed" : status === view;
}

type Load =
  | { state: "loading" }
  | { state: "error" }
  | {
      state: "ready";
      /** The filters this list was loaded for. */
      key: string;
      events: FeedEvent[];
      refreshing: boolean;
      scoringState: ScoringState;
      unscoredCount: number;
      tonightCount: number;
    };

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
  const navigate = useNavigate();
  // The open card lives in the URL (?event=ID), so Back closes it and a link reopens it.
  const openId = Number(searchParams.get("event") ?? Number.NaN);
  // Whether this session pushed the ?event entry: then closing goes Back instead of replacing.
  const pushedDetails = useRef(false);
  // The card last opened here: the panel stays readable after an unsave drops it from the list.
  const [opened, setOpened] = useState<FeedEvent | null>(null);
  const [onboarded, setOnboarded] = useState<boolean | null>(null);
  const [profile, setProfile] = useState<AskAiProfile | null>(null);
  const [enabledFormats, setEnabledFormats] = useState<FeedFormat[] | undefined>(undefined);
  const [enabledTypes, setEnabledTypes] = useState<string[] | undefined>(undefined);
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [scoring, setScoring] = useState(false);
  // The first scoring as a poster: the titles it bills, when it started, and whether the scores
  // have landed (then it re-bills the real lineup and hands off to the cards).
  const [poster, setPoster] = useState<{
    titles: PosterTitle[];
    since: number;
    landed: boolean;
  } | null>(null);
  // Where each cover stood on the deck, for the cards to pick it up from once the list mounts.
  const landing = useRef<Map<number, Landing> | null>(null);
  // Cards rise in only when the list first appears, never on a re-sort (that is FLIP's slide).
  const [listEntered, setListEntered] = useState(false);
  const listShown = load.state === "ready" && load.events.length > 0;
  useEffect(() => {
    if (!listShown || listEntered) return;
    const timer = window.setTimeout(() => {
      setListEntered(true);
      // Outlasts the print-in (900ms, last card queued 560ms in; index.css .lineup-print).
    }, 1600);
    return () => {
      window.clearTimeout(timer);
    };
  }, [listShown, listEntered]);

  const [scoreAttempted, setScoreAttempted] = useState(false);
  // Per-filter view state: automatically resets whenever queryKey changes (zero setState-in-effect).
  const [viewUi, setViewUi] = useState<{
    key: string;
    showLower: boolean;
    featuredLimit: number;
    lowerLimit: number;
    confirmClear: boolean;
  }>({
    key: queryKey,
    showLower: false,
    featuredLimit: FEATURED_PAGE,
    lowerLimit: LOWER_PAGE,
    confirmClear: false,
  });
  const activeUi =
    viewUi.key === queryKey
      ? viewUi
      : {
          key: queryKey,
          showLower: false,
          featuredLimit: FEATURED_PAGE,
          lowerLimit: LOWER_PAGE,
          confirmClear: false,
        };
  const updateUi = (patch: Partial<Omit<typeof activeUi, "key">>) => {
    setViewUi({ ...activeUi, ...patch, key: queryKey });
  };
  const [adding, setAdding] = useState(false);
  const [clearing, setClearing] = useState(false);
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
  // The control last focused in the list: an event changing between card and row is rebuilt.
  const lastFocused = useRef<{ element: Element; eventId: string } | null>(null);
  // Whether this user's Going counts in "N going" (their Who's Going setting).
  const showGoing = useRef(false);
  // The event just added by link: pinned to the top for this session, then scrolled to.
  const [pinnedId, setPinnedId] = useState<number | null>(null);
  const revealPinned = useRef(false);
  // Bumped when a Going write lands, so open "N going" lists refetch.
  const [goingWrites, setGoingWrites] = useState(0);

  const posterShown = poster !== null && query.view === "all";
  // The list's mount after the poster counts as a change, so FLIP records where the cards start.
  const listRef = useFlip<HTMLDivElement>(
    load.state === "ready"
      ? `${posterShown ? "poster" : "list"}:${load.events.map((event) => event.id).join(",")}`
      : "",
  );
  // The poster handed off: fly each cover in from where it stood on the deck.
  useLayoutEffect(() => {
    const spots = landing.current;
    const list = listRef.current;
    if (posterShown || !listShown || spots === null || list === null) return;
    landing.current = null;
    flyIntoCards(list, spots);
  }, [posterShown, listShown, listRef]);
  const posterDone = useCallback((spots: Map<number, Landing>) => {
    landing.current = spots;
    setListEntered(true);
    setPoster(null);
  }, []);

  const showToast = (message: string, action?: Toast["action"]) => {
    setToastPaused(false);
    setToast((previous) => ({
      id: (previous?.id ?? 0) + 1,
      message,
      ...(action === undefined ? {} : { action }),
    }));
  };

  // Only Undo intercepts input. Passive messages must never block the card below.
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
    const last = lastFocused.current;
    if (target === null) {
      if (last === null || last.element.isConnected) return;
      lastFocused.current = null;
      if (document.activeElement !== null && document.activeElement !== document.body) return;
      document
        .querySelector<HTMLElement>(`[data-event-id="${last.eventId}"] .event-open`)
        ?.focus({ preventScroll: true });
      return;
    }
    // The wall is inert under the open details panel; its close hands focus on instead.
    if (document.querySelector("dialog[open]") !== null) return;
    focusAfter.current = null;
    // Only when the activated button vanished; never steal focus that is somewhere real.
    if (document.activeElement !== null && document.activeElement !== document.body) return;
    const next =
      target === "heading"
        ? headingRef.current
        : document.querySelector<HTMLElement>(`[data-event-id="${String(target)}"] .event-open`);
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
      setLoad({
        state: "ready",
        key,
        events: withOverrides(feed.events, view),
        refreshing: false,
        scoringState: feed.scoringState,
        unscoredCount: feed.unscoredCount,
        tonightCount: feed.tonightCount,
      });
      return feed;
    } catch (error) {
      // No profile yet: onboarding comes first (/me says the same, whichever lands first).
      if (error instanceof ApiFailure && error.status === 409) setOnboarded(false);
      // An old list under new filters would be wrong: show the error with its retry instead.
      else if (request === latestRequest.current) setLoad({ state: "error" });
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
        setProfile(me.profile);
        showGoing.current = me.profile?.showGoing === true;
        if (me.profile !== null) {
          let formats: FeedFormat[] = [...me.profile.formats];
          // Users with no curated home city ("Other / anywhere") see every in-person event as
          // abroad/travel, never "local", so drop Nearby and keep Travel.
          if (me.profile.cityId === null) {
            formats = formats.filter((format) => format !== "local");
            if (!formats.includes("travel")) formats.push("travel");
          }
          setEnabledFormats(formats);
          setEnabledTypes(me.profile.opportunityTypes);
        }
        setOnboarded(me.profile !== null);
      })
      .catch(() => {
        // The feed loads beside this: keep it if it is already there.
        if (run.active)
          setLoad((current) => (current.state === "ready" ? current : { state: "error" }));
      });
    return () => {
      run.active = false;
    };
  }, [session.status, attempt]);

  // The feed for the current filters. The first successful load also starts background scoring.
  // It loads beside /me rather than after it; someone without a profile gets a 409 here.
  const mayHaveProfile = onboarded !== false;
  useEffect(() => {
    if (session.status !== "signed-in" || !mayHaveProfile) return;
    const run = { active: true };
    const alive = () => run.active;
    void (async () => {
      try {
        const feed = await fetchFeed();
        if (feed === null || !feed.scoringPending || scoredOnce.current || !alive()) return;
        scoredOnce.current = true;
        setScoreAttempted(true);
        setScoring(true);
        // Only For you bills a preview: a first load on another view gets no poster.
        if (feed.events.length === 0 && feed.preview.length > 0)
          setPoster({ titles: feed.preview, since: Date.now(), landed: false });
        try {
          const result = await api<ScoreResponse>("/score", { method: "POST" });
          const next = await fetchFeed();
          if (next !== null && next.events.length > 0)
            setPoster((current) => (current === null ? null : { ...current, landed: true }));
          else setPoster(null);
          if (result.capped === true && next !== null) {
            setLoad((current) =>
              current.state === "ready" ? { ...current, scoringState: "capped" } : current,
            );
          }
        } catch {
          setPoster(null);
          // Leave the loading skeletons behind and surface a clear retry banner instead of spinning forever.
          if (alive()) {
            setLoad((current) =>
              current.state === "ready" && current.scoringState === "pending"
                ? { ...current, scoringState: "fallback" }
                : current,
            );
          }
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
  }, [session.status, mayHaveProfile, queryKey, attempt, fetchFeed]);

  const changeQuery = (next: FeedQuery) => {
    const params = paramsFromQuery(next);
    const open = searchParams.get("event");
    if (open !== null) params.set("event", open);
    setSearchParams(params, { replace: true });
  };

  const recordOpen = useRecommendationViews(
    query.view === "all" && load.state === "ready" && load.key === queryKey && !posterShown,
  );
  const openDetails = (event: FeedEvent) => {
    if (!event.addedByMe) recordOpen(event.id);
    const params = new URLSearchParams(searchParams);
    params.set("event", String(event.id));
    pushedDetails.current = true;
    setOpened(event);
    setSearchParams(params);
  };

  // The panel closed and its card left the list: focus the neighbour a status change picked,
  // else the heading.
  const focusAfterPanel = useCallback(() => {
    const target = focusAfter.current;
    focusAfter.current = null;
    const next =
      target === null || target === "heading"
        ? null
        : document.querySelector<HTMLElement>(`[data-event-id="${String(target)}"] .event-open`);
    (next ?? headingRef.current)?.focus();
  }, []);

  const openMissing =
    load.state === "ready" &&
    load.key === queryKey &&
    !load.refreshing &&
    Number.isFinite(openId) &&
    opened?.id !== openId &&
    !load.events.some((event) => event.id === openId);
  useEffect(() => {
    if (!openMissing) return;
    setSearchParams(
      (current) => {
        const params = new URLSearchParams(current);
        params.delete("event");
        return params;
      },
      { replace: true },
    );
  }, [openMissing, setSearchParams]);

  // Back (or any route change) dropped ?event: the next close must not go Back again.
  useEffect(() => {
    if (!Number.isFinite(openId)) pushedDetails.current = false;
  }, [openId]);

  const closeDetails = () => {
    if (pushedDetails.current) {
      pushedDetails.current = false;
      void navigate(-1);
      return;
    }
    const params = new URLSearchParams(searchParams);
    params.delete("event");
    setSearchParams(params, { replace: true });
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
    { undo = false, renderedIds }: { undo?: boolean; renderedIds?: readonly number[] } = {},
  ) => {
    const view = query.view;
    const overrides = statusOverrides.current;
    const hadOverride = overrides.has(event.id);
    const previousOverride = overrides.get(event.id);
    overrides.set(event.id, status);
    if (load.state === "ready" && !belongs(view, status)) {
      const ids = renderedIds ?? load.events.map((item) => item.id);
      const index = ids.indexOf(event.id);
      if (index !== -1) focusAfter.current = ids[index + 1] ?? ids[index - 1] ?? "heading";
    }
    setLoad((current) =>
      current.state === "ready"
        ? { ...current, events: withOverrides(current.events, view) }
        : current,
    );
    const changed = trackOnSuccess("event_status_changed", {
      status: status ?? "cleared",
      score: event.score,
      view,
      undo,
    });
    sendStatus(event.id, status)
      .then(() => {
        changed();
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
                  .querySelector<HTMLElement>(`[data-event-id="${String(event.id)}"] .event-open`)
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
        } else if (status === "hidden") {
          showToast(`Removed “${event.title}” permanently`, {
            label: "Undo",
            run: () => {
              setStatus({ ...event, status }, event.status, { undo: true });
            },
          });
        } else if (!belongs(view, status)) {
          showToast(
            status === null
              ? "Restored to your lineup"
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

  const addDeadlineToCalendar = (event: FeedEvent) => {
    if (!downloadDeadlineIcs(event)) showToast("This opportunity has no application deadline yet.");
  };

  const handleCopyPrompt = (prompt: string) => {
    void copyPrompt(prompt).then((ok) => {
      showToast(ok ? "Prompt copied — paste into Gemini or any AI" : "Couldn't copy prompt.");
    });
  };

  const addedByLink = (eventId: number, already: boolean) => {
    setPinnedId(eventId);
    revealPinned.current = true;
    statusOverrides.current.delete(eventId);
    showToast(already ? "Already in your lineup" : "Added to your lineup");
    const everything = {
      view: "all",
      topOnly: false,
      closingSoon: false,
      types: [],
      format: null,
    } as const;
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

  const clearAllDismissed = async () => {
    if (clearing) return;
    setClearing(true);
    try {
      const { cleared } = await api<ClearDismissedResponse>("/events/dismissed/clear", {
        method: "POST",
      });
      for (const [id, status] of statusOverrides.current) {
        if (status === "dismissed") statusOverrides.current.set(id, "hidden");
      }
      focusAfter.current = "heading";
      updateUi({ confirmClear: false });
      await fetchFeed();
      showToast(
        cleared === 1 ? "Removed 1 dismissed event" : `Removed ${String(cleared)} dismissed events`,
      );
    } catch {
      showToast("Couldn't clear dismissed events. Try again.");
    } finally {
      setClearing(false);
    }
  };

  const retry = () => {
    scoredOnce.current = false;
    setScoreAttempted(false);
    setPoster(null);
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

  const curateForYou = query.view === "all" && !query.topOnly && !query.closingSoon;
  const featured = curateForYou
    ? shown.filter(
        (event) => event.score >= STRONG_MIN_SCORE || event.addedByMe || event.id === pinnedId,
      )
    : shown;
  const lowerScored = curateForYou
    ? shown.filter(
        (event) => event.score < STRONG_MIN_SCORE && !event.addedByMe && event.id !== pinnedId,
      )
    : [];
  // If nothing reaches 6+, show the lower-scored matches right away with a clear note rather than an empty wall.
  const onlyLowerAvailable = curateForYou && featured.length === 0 && lowerScored.length > 0;
  const visibleFeatured = (onlyLowerAvailable ? lowerScored : featured).slice(
    0,
    activeUi.featuredLimit,
  );
  const remainingFeatured =
    (onlyLowerAvailable ? lowerScored : featured).length - visibleFeatured.length;
  const visibleLower =
    activeUi.showLower && !onlyLowerAvailable ? lowerScored.slice(0, activeUi.lowerLimit) : [];
  const remainingLower = lowerScored.length - visibleLower.length;
  const renderedIds = [...visibleFeatured, ...visibleLower].map((event) => event.id);
  const handleCardStatus = (event: FeedEvent, status: UserEventStatus | null) => {
    setStatus(event, status, { renderedIds });
  };
  const listedEvent =
    load.state === "ready" && Number.isFinite(openId)
      ? load.events.find((event) => event.id === openId)
      : undefined;
  const openEvent = listedEvent ?? (opened !== null && opened.id === openId ? opened : null);
  const handlePanelStatus = (event: FeedEvent, status: UserEventStatus | null) => {
    handleCardStatus(event, status);
    // Dismiss and Remove close the panel: keep showing the last state rather than flash Restore.
    if (status !== "dismissed" && status !== "hidden") setOpened({ ...event, status });
    // Re-saved in Saved (or re-dismissed in Dismissed) after leaving: put the card back.
    const view = query.view;
    if (belongs(view, status)) {
      setLoad((current) =>
        current.state === "ready" && !current.events.some((item) => item.id === event.id)
          ? {
              ...current,
              events: [...current.events, { ...event, status }].sort((a, b) => b.score - a.score),
            }
          : current,
      );
    }
  };

  // Cards are for the picks in For you; the other views are lists you come back to.
  const topPicks = query.view === "all" ? visibleFeatured.slice(0, TOP_PICKS) : [];
  const rows = visibleFeatured.slice(topPicks.length);

  const viewLabel = VIEWS.find((view) => view.value === query.view)?.label ?? "";
  const waitingForScores =
    load.state === "ready" &&
    query.view === "all" &&
    load.events.length === 0 &&
    (scoring || (load.scoringState === "pending" && !scoreAttempted));
  const extraUnscored =
    load.state === "ready" && !scoring && query.view === "all" && load.scoringState === "ready"
      ? load.tonightCount
      : 0;
  // After a profile change only the top candidates are scored at once; the nightly run scores the rest.
  const overnightNote =
    extraUnscored > 0
      ? `Your top ${String(TOP_CANDIDATES)} are scored; ${String(extraUnscored)} more ${extraUnscored === 1 ? "is" : "are"} checked tonight, so a few may appear tomorrow.`
      : null;
  const home = profile?.cityId == null ? undefined : homeById(profile.cityId);
  // Only people looking for nearby events need to know local coverage is thin.
  const betaHome =
    home !== undefined && isBetaHome(home) && profile?.formats.includes("local") === true
      ? home
      : undefined;
  const statusLine =
    scoring || waitingForScores
      ? "Scoring your top events…"
      : load.state === "ready"
        ? query.view === "all"
          ? onlyLowerAvailable
            ? `${String(lowerScored.length)} ${lowerScored.length === 1 ? "event" : "events"} below 6, best first`
            : lowerScored.length > 0
              ? `${String(featured.length)} strong ${featured.length === 1 ? "match" : "matches"} (6+) · ${String(lowerScored.length)} under 6 tucked away`
              : `${String(count)} ${count === 1 ? "event" : "events"}, best match first`
          : `${String(count)} ${viewLabel.toLowerCase()}`
        : "";
  const scoringBanner =
    load.state === "ready" && !scoring && query.view === "all"
      ? load.scoringState === "capped"
        ? {
            title: "Daily AI scoring limit reached",
            body: "You can still browse your scored lineup and edit non-scoring settings. New profile scoring unlocks again after midnight UTC.",
            canRetry: false,
          }
        : load.scoringState === "fallback"
          ? {
              title: "AI scoring was temporarily busy",
              body: "Some events haven't been scored yet and will update automatically on the next refresh.",
              canRetry: true,
            }
          : null
      : null;

  const toastRegion = (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center px-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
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
          className="on-ink flex w-full max-w-md animate-toast items-center justify-between gap-3 rounded-control py-1.5 pl-4 pr-2 shadow-toast"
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
              className="pointer-events-auto min-h-11 shrink-0 rounded-control px-3 font-semibold text-accent-text transition-colors duration-150 hover:bg-fg/8"
            >
              {toast.action.label}
            </button>
          )}
        </div>
      )}
    </div>
  );

  return (
    <div className="min-h-dvh">
      <Masthead to="/app" compact>
        <InstallApp className={`${mastLinkClass} max-[22rem]:hidden`} />
        <Link to="/sources" className={mastLinkClass}>
          Sources
        </Link>
        <Link to="/onboarding" className={mastLinkClass}>
          Profile
        </Link>
        <button type="button" onClick={() => void auth.signOut()} className={mastLinkClass}>
          Sign out
        </button>
      </Masthead>

      <main className={`${pageClass} pb-28`}>
        <div className="grid grid-cols-[1fr_auto] items-center gap-x-5 pt-4 sm:grid-cols-[auto_1fr_auto] sm:pt-7">
          <h1 ref={headingRef} tabIndex={-1} className="type-display text-display-xl outline-none">
            Your lineup
          </h1>
          <p
            className="order-last col-span-2 flex min-h-6 items-center gap-2 text-dim sm:order-none sm:col-span-1 sm:pt-2.5"
            role="status"
            aria-live="polite"
          >
            {scoring && (
              <span
                aria-hidden="true"
                className="size-2 shrink-0 animate-pulse rounded-pill bg-accent"
              />
            )}
            {statusLine}
          </p>
          <button
            type="button"
            aria-expanded={adding}
            aria-controls="add-event"
            onClick={() => {
              setAdding((open) => !open);
            }}
            className={`${buttonBase} ${adding ? ghostLook : inkLook}`}
          >
            {adding ? "Close" : "Add event"}
          </button>
        </div>
        <div id="add-event" hidden={!adding} className="pt-4 lg:max-w-xl">
          {/* Stays mounted while closed, so a link being read still reports back here. */}
          <AddByLink open={adding} onAdded={addedByLink} />
        </div>
        {overnightNote !== null && (
          <p className="pt-1 text-dim" data-testid="overnight-note">
            {overnightNote}
          </p>
        )}
        {betaHome !== undefined && (
          <p className="pt-1 text-dim">
            {betaHome.countrywide === true ? "Outside Athens" : betaHome.name} is in beta: few local
            sources yet, so nearby events are thin.
          </p>
        )}

        <div className="pt-4">
          <FeedFilters
            query={query}
            onChange={changeQuery}
            {...(enabledFormats === undefined ? {} : { enabledFormats })}
            {...(enabledTypes === undefined ? {} : { enabledTypes })}
          />
        </div>

        <section aria-label="Lineup" className="pt-6">
          {scoringBanner !== null && (
            <div
              role="status"
              data-testid="scoring-banner"
              className="mb-6 flex flex-col items-start gap-2 rounded-card bg-surface-2 px-5 py-4"
            >
              <div className="flex flex-col gap-1">
                <p className="font-semibold text-fg">{scoringBanner.title}</p>
                <p className="text-dim">{scoringBanner.body}</p>
              </div>
              {scoringBanner.canRetry && (
                <Button variant="ghost" onClick={retry}>
                  Try scoring again
                </Button>
              )}
            </div>
          )}

          {load.state === "ready" &&
            query.view === "dismissed" &&
            shown.length > 0 &&
            !hasRefinements(query) && (
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-card bg-surface-2 px-5 py-3">
                <p className="text-dim">
                  Dismissed events stay out of your lineup. Restore one, or remove them permanently.
                </p>
                {activeUi.confirmClear ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="ghost"
                      disabled={clearing}
                      onClick={() => {
                        updateUi({ confirmClear: false });
                      }}
                    >
                      Cancel
                    </Button>
                    <button
                      type="button"
                      disabled={clearing}
                      onClick={() => void clearAllDismissed()}
                      className="inline-flex min-h-11 items-center justify-center rounded-control bg-danger px-5 font-semibold text-ground transition-opacity duration-150 hover:opacity-90 active:scale-97 disabled:opacity-50"
                    >
                      {clearing ? "Removing…" : `Remove all ${String(shown.length)}`}
                    </button>
                  </div>
                ) : (
                  <Button
                    variant="ghost"
                    onClick={() => {
                      updateUi({ confirmClear: true });
                    }}
                  >
                    Clear all
                  </Button>
                )}
              </div>
            )}

          {onlyLowerAvailable && !posterShown && (
            <p className="mb-4 rounded-card bg-surface-2 px-5 py-3 text-dim">
              No 6+ matches right now — showing the {String(lowerScored.length)} closest below 6.
            </p>
          )}
          {load.state === "ready" && posterShown && (
            <PosterStage
              titles={poster.titles}
              since={poster.since}
              count={load.unscoredCount}
              place={posterPlace(profile)}
              final={
                // Only a list loaded for these filters: after a view switch the old one lingers.
                poster.landed && load.key === queryKey && !load.refreshing
                  ? onlyLowerAvailable
                    ? lowerScored
                    : featured
                  : null
              }
              onDone={posterDone}
            />
          )}
          {(load.state === "loading" || (waitingForScores && !posterShown)) && (
            <ol className={topPicksClass} aria-label="Loading your lineup" aria-busy="true">
              <EventCardSkeleton />
              <EventCardSkeleton />
              <EventCardSkeleton />
            </ol>
          )}

          {load.state === "error" && (
            <div
              role="alert"
              className="flex flex-col items-center gap-5 rounded-card bg-surface-2 px-6 py-14 text-center"
            >
              <div className="flex flex-col gap-1">
                <h2 className="type-display text-display-md">Couldn't load your lineup</h2>
                <p className="text-dim">Check your connection, then try again.</p>
              </div>
              <Button variant="ghost" onClick={retry}>
                Try again
              </Button>
            </div>
          )}

          {load.state === "ready" && !waitingForScores && load.events.length === 0 && (
            <div className="flex flex-col items-center gap-5 rounded-card bg-surface-2 px-6 py-14 text-center">
              {hasRefinements(query) ? (
                <>
                  <div className="flex flex-col gap-1">
                    <h2 className="type-display text-display-md">Nothing matches these filters</h2>
                    <p className="text-dim">Try fewer filters, or clear them all.</p>
                  </div>
                  <Button
                    variant="ghost"
                    onClick={() => {
                      changeQuery({
                        view: query.view,
                        topOnly: false,
                        closingSoon: false,
                        types: [],
                        format: null,
                      });
                    }}
                  >
                    Clear filters
                  </Button>
                </>
              ) : (
                <>
                  <div className="flex flex-col gap-1">
                    <h2 className="type-display text-display-md">{EMPTY_COPY[query.view].title}</h2>
                    <p className="text-dim">{EMPTY_COPY[query.view].body}</p>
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

          {load.state === "ready" && load.events.length > 0 && !posterShown && (
            <>
              <div
                ref={listRef}
                onFocus={({ target }) => {
                  const eventId = target.closest<HTMLElement>("[data-event-id]")?.dataset.eventId;
                  lastFocused.current = eventId === undefined ? null : { element: target, eventId };
                }}
                className={`${listEntered ? "" : "lineup-print "}flex flex-col gap-12 transition-opacity duration-200 ${load.refreshing && !scoring ? "opacity-60" : ""}`}
              >
                {topPicks.length > 0 && (
                  <ol
                    className={topPicksClass}
                    aria-label="Top picks, best match first"
                    aria-busy={load.refreshing}
                  >
                    {topPicks.map((event) => (
                      <EventCard
                        key={event.id}
                        event={event}
                        onStatus={handleCardStatus}
                        onOpen={openDetails}
                      />
                    ))}
                  </ol>
                )}
                {rows.length > 0 && (
                  <ol
                    className={rowsClass}
                    aria-label={
                      query.view === "all" ? "More events, best match first" : `${viewLabel} events`
                    }
                    aria-busy={load.refreshing}
                  >
                    {rows.map((event) => (
                      <EventRow
                        key={event.id}
                        event={event}
                        onStatus={handleCardStatus}
                        onOpen={openDetails}
                      />
                    ))}
                  </ol>
                )}
              </div>

              {remainingFeatured > 0 && (
                <div className="mt-6 flex justify-center">
                  <Button
                    variant="ghost"
                    onClick={() => {
                      updateUi({ featuredLimit: activeUi.featuredLimit + FEATURED_PAGE });
                    }}
                  >
                    Show {String(Math.min(FEATURED_PAGE, remainingFeatured))} more{" "}
                    {curateForYou && !onlyLowerAvailable ? "strong matches" : "events"}
                  </Button>
                </div>
              )}

              {curateForYou && !onlyLowerAvailable && lowerScored.length > 0 && (
                <div className="mt-10 flex flex-col gap-2" data-testid="lower-scored-section">
                  <button
                    type="button"
                    aria-expanded={activeUi.showLower}
                    onClick={() => {
                      updateUi({ showLower: !activeUi.showLower });
                    }}
                    className={`${buttonBase} ${ghostLook} self-start`}
                  >
                    <span>
                      {activeUi.showLower
                        ? "Hide lower-scored events"
                        : `Show ${String(lowerScored.length)} lower-scored ${lowerScored.length === 1 ? "event" : "events"} (under ${String(STRONG_MIN_SCORE)})`}
                    </span>
                    <ChevronIcon open={activeUi.showLower} />
                  </button>
                  {!activeUi.showLower && (
                    <p className="text-dim">
                      Tucked away so your lineup stays focused on events worth your time.
                    </p>
                  )}
                  {activeUi.showLower && (
                    <>
                      <ol className={`${rowsClass} pt-5`} aria-label="Lower-scored events">
                        {visibleLower.map((event) => (
                          <EventRow
                            key={event.id}
                            event={event}
                            onStatus={handleCardStatus}
                            onOpen={openDetails}
                          />
                        ))}
                      </ol>
                      {remainingLower > 0 && (
                        <div className="flex justify-center pt-6">
                          <Button
                            variant="ghost"
                            onClick={() => {
                              updateUi({ lowerLimit: activeUi.lowerLimit + LOWER_PAGE });
                            }}
                          >
                            Show {String(Math.min(LOWER_PAGE, remainingLower))} more lower-scored
                            events
                          </Button>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </>
          )}
        </section>
      </main>

      <EventDetails
        event={openEvent}
        profile={profile}
        onClose={closeDetails}
        onStatus={handlePanelStatus}
        onCalendar={addToCalendar}
        onDeadlineCalendar={addDeadlineToCalendar}
        onCopyPrompt={handleCopyPrompt}
        goersKey={goingWrites}
        onFocusFallback={focusAfterPanel}
      >
        {toastRegion}
      </EventDetails>

      {openEvent === null && toastRegion}
    </div>
  );
}
