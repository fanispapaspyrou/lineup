import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { measure, reducedMotion, type Landing } from "../lib/poster.ts";
import type { FeedEvent, PosterTitle } from "../shared/api.ts";
import { ScoreMark } from "./ScoreMark.tsx";
import { SiftField, type SiftHandle } from "./SiftField.tsx";

/** How many scores the panel shows before the feed takes them: the feed's top row. */
const SCORED = 3;
const TURN_MS = 1100;
/** How often the field is scanned while the scores are worked out. */
const SCAN_MS = 3200;
/** How long the scores stay, filling up, before they fly into the feed. */
const HOLD_MS = 3100;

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
  /** The scored lineup, best first, once it lands: it takes the panel, then hands off. */
  final: FeedEvent[] | null;
  /** Where each score stood, for the cards to pick it up from. */
  onDone: (landing: Map<number, Landing>) => void;
}

/**
 * The first AI scoring, as the sift: the field is scanned again and again while each candidate is
 * read. When the scores land, its particles fill the best three, and those fly into their cards in
 * the feed (AppHome runs that last step with `flyIntoCards`).
 */
export function PosterStage({ titles, since, count, place, final, onDone }: PosterStageProps) {
  const field = useRef<SiftHandle>(null);
  const scores = useRef<HTMLOListElement>(null);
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
    field.current?.fill(scores.current);
    const timer = window.setTimeout(
      () => {
        const marks = scores.current?.querySelectorAll<HTMLElement>("[data-poster-id]") ?? [];
        onDoneRef.current(measure(marks));
      },
      still || nothing ? 0 : HOLD_MS,
    );
    return () => {
      window.clearTimeout(timer);
    };
  }, [landed, still, nothing]);

  const reading = titles[turn % Math.max(titles.length, 1)];

  return (
    <div
      data-testid="scoring-stage"
      data-field
      className="on-ink relative isolate flex min-h-[32rem] flex-col gap-10 overflow-hidden rounded-card p-5 sm:min-h-[34rem] sm:p-8"
    >
      <div className="absolute inset-0 -z-10">
        {landed ? <SiftField ref={field} /> : <SiftField ref={field} every={SCAN_MS} />}
      </div>
      <StepAnnouncer since={since} count={count} />
      <div className="flex items-baseline justify-between gap-x-4 text-fg-soft">
        <span>
          <span className="font-semibold text-fg">Scoring your lineup</span> · {place}
        </span>
        <Clock since={since} />
      </div>
      <div aria-hidden="true">
        {final === null ? (
          <div data-quiet className="w-fit max-w-3xl">
            <p className="text-lg text-fg-soft">Reading</p>
            <p
              key={turn}
              className="type-display line-clamp-3 animate-rise wrap-anywhere text-display-lg sm:text-display-xl"
            >
              {reading?.title}
            </p>
          </div>
        ) : (
          <ol ref={scores} className="grid grid-cols-1 gap-x-10 gap-y-6 sm:grid-cols-3">
            {final.slice(0, SCORED).map((event) => (
              <li key={event.id} data-quiet className="flex min-w-0 items-start gap-4 sm:flex-col">
                <span data-poster-id={event.id} className="flex shrink-0">
                  <ScoreMark event={event} size="lg" />
                </span>
                <span className="line-clamp-2 min-w-0 max-w-full wrap-anywhere text-lg font-semibold leading-snug tracking-tight">
                  {event.title}
                </span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}
