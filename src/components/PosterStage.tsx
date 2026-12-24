import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { coverFacts } from "../lib/cover.ts";
import { measure, reducedMotion, type Landing } from "../lib/poster.ts";
import type { FeedEvent, PosterTitle } from "../shared/api.ts";
import { CoverDeck } from "./CoverDeck.tsx";
import { ScoreBadge } from "./EventCover.tsx";

/** Covers dealt into the deck, before and after the scores land. */
const DEALT = 9;
const SCORED = 5;
const TURN_MS = 1100;
/** How long the scored deck stays before the covers fly into the feed. */
const HOLD_MS = 1700;

/** mm:ss since the scoring started, ticking on its own so the poster doesn't re-render. */
function Clock({ since }: { since: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(Date.now());
    }, 500);
    return () => {
      window.clearInterval(timer);
    };
  }, []);
  const seconds = Math.max(0, Math.floor((now - since) / 1000));
  return (
    <span className="tabular-nums">
      {String(Math.floor(seconds / 60)).padStart(2, "0")}:{String(seconds % 60).padStart(2, "0")}
    </span>
  );
}

/** What the scorer is doing, by elapsed seconds (scoring is one request, so steps are paced). */
function stepFor(seconds: number, count: number): string {
  if (seconds < 2) return "Reading your profile";
  if (seconds < 9) return count > 0 ? `Checking ${String(count)} events` : "Checking events";
  if (seconds < 18) return "Scoring the best matches";
  return "Writing why each one fits";
}

function StepAnnouncer({ since, count }: { since: number; count: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => {
      window.clearInterval(timer);
    };
  }, []);
  return (
    <p role="status" aria-live="polite" className="sr-only">
      {stepFor((now - since) / 1000, count)}
    </p>
  );
}

interface PosterStageProps {
  /** The candidates being checked, best guess first. */
  titles: PosterTitle[];
  /** When the scoring started (ms). */
  since: number;
  /** Candidates checked in all, for the step line. */
  count: number;
  /** "Athens · Online". */
  place: string;
  /** The scored lineup, best first, once it lands: it takes the deck, then hands off. */
  final: FeedEvent[] | null;
  /** Where each cover stood, for the cards to pick it up from. */
  onDone: (landing: Map<number, Landing>) => void;
}

/**
 * The first AI scoring as a deck of covers: it turns to each candidate as it is read. When the
 * scores land the best match comes to the front with its score, and every cover flies into its
 * card in the feed (AppHome runs that last step with `flyIntoCards`).
 */
export function PosterStage({ titles, since, count, place, final, onDone }: PosterStageProps) {
  const root = useRef<HTMLDivElement>(null);
  const [still] = useState(reducedMotion);
  const [turn, setTurn] = useState(0);
  const onDoneRef = useRef(onDone);
  useLayoutEffect(() => {
    onDoneRef.current = onDone;
  });
  const landed = final !== null;
  const nothing = final?.length === 0;

  useEffect(() => {
    if (still || landed) return;
    const timer = window.setInterval(() => {
      setTurn((current) => current + 1);
    }, TURN_MS);
    return () => {
      window.clearInterval(timer);
    };
  }, [still, landed]);

  useEffect(() => {
    if (!landed) return;
    const timer = window.setTimeout(
      () => {
        const covers = root.current?.querySelectorAll<HTMLElement>("[data-poster-id]") ?? [];
        onDoneRef.current(measure(covers));
      },
      still || nothing ? 0 : HOLD_MS,
    );
    return () => {
      window.clearTimeout(timer);
    };
  }, [landed, still, nothing]);

  const items =
    final === null
      ? titles.slice(0, DEALT)
      : final.slice(0, SCORED).map((event) => ({
          id: event.id,
          type: event.type,
          title: event.title,
          facts: coverFacts(event),
          badge: <ScoreBadge event={event} />,
        }));
  const front = final === null ? items[turn % Math.max(items.length, 1)] : items[0];

  return (
    <div
      ref={root}
      data-testid="scoring-stage"
      className="-mx-4 [--deck-size:clamp(11.5rem,17vw,13.5rem)] flex flex-col gap-8 overflow-x-clip px-4 pb-8 pt-4 sm:-mx-6 sm:px-6"
    >
      <StepAnnouncer since={since} count={count} />
      <div className="flex items-baseline justify-between gap-x-4 text-dim">
        <span>
          <span className="font-semibold text-fg">Scoring your lineup</span> · {place}
        </span>
        <Clock since={since} />
      </div>
      <div aria-hidden="true" className="flex flex-col gap-8">
        {front !== undefined && <CoverDeck items={items} front={front.id} />}
        <p className="text-center text-lg text-dim">
          {final === null ? "Reading " : "Your best match: "}
          <span className="font-semibold text-fg">{front?.title}</span>
        </p>
      </div>
    </div>
  );
}
