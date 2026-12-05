import { useCallback, useEffect, useRef, useState } from "react";
import { Link, Navigate } from "react-router";
import { Wordmark } from "../components/ui.tsx";
import { api } from "../lib/api.ts";
import { auth } from "../lib/auth.ts";
import { formatDay, formatEventDates } from "../lib/format.ts";
import { useSession } from "../lib/session-context.ts";
import type { FeedEvent, FeedResponse, MeResponse } from "../shared/api.ts";

// M2 stand-in for the feed: scored events in order. M3 replaces it with the full feed UI.

const ACCESS_LABEL = {
  open: "Open",
  application: "Application required",
  invite: "Invite only",
} as const;
const TYPE_LABEL: Record<string, string> = {
  hackathon: "Hackathon",
  conference: "Conference",
  meetup: "Meetup",
  competition: "Competition",
  workshop: "Workshop",
  accelerator: "Accelerator",
};

function place(event: FeedEvent): string {
  if (event.isOnline) return "Online";
  const cityCountry = [event.city, event.country].filter((part) => part !== null).join(", ");
  return cityCountry === "" ? event.locationText : cityCountry;
}

function EventRow({ event }: { event: FeedEvent }) {
  const quick = event.scoreSource === "quick";
  return (
    <li
      className="flex gap-4 rounded-card border border-line bg-card p-4 sm:p-5"
      data-testid="event-card"
      data-event-id={event.id}
    >
      <div
        className={`flex size-14 shrink-0 flex-col items-center justify-center rounded-2xl font-display transition-colors duration-300 ${
          quick
            ? "bg-paper text-muted"
            : event.score >= 8
              ? "bg-accent text-card"
              : "bg-ink text-paper"
        }`}
        aria-label={`Score ${String(event.score)} out of 10${quick ? ", quick match" : ""}`}
      >
        <span className="text-2xl font-extrabold leading-none" data-testid="score">
          {event.score}
        </span>
        <span aria-hidden="true" className="text-xs uppercase tracking-wider opacity-80">
          /10
        </span>
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <p className="text-muted">
          {TYPE_LABEL[event.type] ?? event.type} ·{" "}
          {formatEventDates(event.startsAt, event.endsAt, event.timezone)} · {place(event)}
        </p>
        <h2 className="text-lg font-bold leading-snug tracking-tight">
          <a href={event.url} target="_blank" rel="noreferrer" className="hover:underline">
            {event.title}
          </a>
        </h2>
        {quick ? (
          <p className="text-muted">Quick match</p>
        ) : (
          <p className="animate-[fade-up_300ms_ease-out]" data-testid="reason">
            <span className="sr-only">Why it fits you: </span>
            {event.reason}
          </p>
        )}
        {event.accessType !== null && (
          <p>
            <span className="font-medium">{ACCESS_LABEL[event.accessType]}</span>
            {event.applyDeadline !== null && (
              <> · apply by {formatDay(event.applyDeadline, event.timezone)}</>
            )}
            {event.resultsDate !== null && (
              <> · results {formatDay(event.resultsDate, event.timezone)}</>
            )}
          </p>
        )}
      </div>
    </li>
  );
}

type Load = { state: "loading" } | { state: "error" } | { state: "ready"; feed: FeedResponse };

export function AppHome() {
  const session = useSession();
  const [onboarded, setOnboarded] = useState<boolean | null>(null);
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [scoring, setScoring] = useState(false);
  const scoredOnce = useRef(false);

  const fetchFeed = useCallback(async () => {
    const feed = await api<FeedResponse>("/feed");
    setLoad({ state: "ready", feed });
    return feed;
  }, []);

  useEffect(() => {
    if (session.status !== "signed-in") return;
    // An object, so the cleanup's write is visible to the async closure (and to the linter).
    const run = { active: true };
    const alive = () => run.active;
    void (async () => {
      try {
        const me = await api<MeResponse>("/me");
        if (!alive()) return;
        setOnboarded(me.profile !== null);
        if (me.profile === null) return;
        const feed = await fetchFeed();
        // Heuristic order is on screen; score in the background, then show the scores.
        if (feed.scoringPending && !scoredOnce.current && alive()) {
          scoredOnce.current = true;
          setScoring(true);
          try {
            await api("/score", { method: "POST" });
            if (alive()) await fetchFeed();
          } catch {
            // Quick matches stay; the next visit retries quietly.
          } finally {
            if (alive()) setScoring(false);
          }
        }
      } catch {
        if (alive()) setLoad({ state: "error" });
      }
    })();
    return () => {
      run.active = false;
    };
  }, [session.status, fetchFeed]);

  if (session.status === "signed-out") return <Navigate to="/signin" replace />;
  if (onboarded === false) return <Navigate to="/onboarding" replace />;

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col gap-6 px-4 pb-16 pt-6 sm:px-6">
      <header className="flex items-center justify-between gap-4">
        <Wordmark to="/app" />
        <nav className="flex items-center gap-4">
          <Link to="/onboarding" className="underline-offset-4 hover:underline">
            Profile
          </Link>
          <button
            type="button"
            onClick={() => void auth.signOut()}
            className="text-muted underline-offset-4 hover:underline"
          >
            Sign out
          </button>
        </nav>
      </header>
      <div className="flex flex-col gap-1">
        <h1 className="text-4xl font-extrabold tracking-tight">Your lineup</h1>
        <p className="min-h-6 text-muted" role="status" aria-live="polite">
          {scoring
            ? "Scoring events for you…"
            : load.state === "ready"
              ? `${String(load.feed.events.length)} events, best first`
              : ""}
        </p>
      </div>
      {load.state === "loading" && <p className="text-muted">Loading your lineup…</p>}
      {load.state === "error" && (
        <p role="alert" className="text-danger">
          Couldn't load your lineup. Check your connection and refresh.
        </p>
      )}
      {load.state === "ready" && load.feed.events.length === 0 && (
        <div className="rounded-card border border-dashed border-line p-6 text-muted">
          Nothing matches yet. New events land every morning. Widening your formats or interests in{" "}
          <Link to="/onboarding" className="text-ink underline underline-offset-4">
            your profile
          </Link>{" "}
          shows more now.
        </div>
      )}
      {load.state === "ready" && load.feed.events.length > 0 && (
        <ol className="flex flex-col gap-3" aria-label="Events, best match first">
          {load.feed.events.map((event) => (
            <EventRow key={event.id} event={event} />
          ))}
        </ol>
      )}
    </main>
  );
}
