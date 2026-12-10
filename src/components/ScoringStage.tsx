import { useEffect, useState } from "react";
import { EventCardSkeleton } from "./EventCard.tsx";

const GLYPHS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#%&*+";
const FLIP_MS = 45;

function reducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * A split-flap board: each letter flicks through glyphs, then lands left to right. Re-runs when
 * the text changes. Reduced motion shows the text at once.
 */
function scramble(text: string, elapsed: number): string {
  let out = "";
  for (let index = 0; index < text.length; index++) {
    const char = text.charAt(index);
    out +=
      char === " " || elapsed > 260 + index * 55
        ? char
        : GLYPHS.charAt(Math.floor(Math.random() * GLYPHS.length));
  }
  return out;
}

/**
 * A split-flap board: each letter flicks through glyphs, then lands left to right. Key it by the
 * text so a new text starts scrambled. Screen readers get `spoken` (the text in normal case).
 * Reduced motion shows the text at once.
 */
export function SplitFlap({
  text,
  spoken,
  className = "",
}: {
  text: string;
  spoken: string;
  className?: string;
}) {
  const still = reducedMotion();
  const [shown, setShown] = useState(() => (still ? text : scramble(text, 0)));
  useEffect(() => {
    if (still) return;
    const start = performance.now();
    const timer = window.setInterval(() => {
      const next = scramble(text, performance.now() - start);
      setShown(next);
      if (next === text) window.clearInterval(timer);
    }, FLIP_MS);
    return () => {
      window.clearInterval(timer);
    };
  }, [text, still]);
  return (
    <span className={className}>
      <span className="sr-only">{spoken}</span>
      <span aria-hidden="true">{still ? text : shown}</span>
    </span>
  );
}

/** What the scorer is doing, by elapsed seconds: scoring is one request, so the steps are paced. */
function stepsFor(count: number) {
  return [
    { at: 0, label: "Reading your profile" },
    { at: 2, label: count > 0 ? `Checking ${String(count)} events` : "Checking events" },
    {
      at: 9,
      label: count > 0 ? `Scoring the best ${String(Math.min(count, 50))}` : "Scoring the best",
    },
    { at: 18, label: "Writing why each fits" },
  ];
}

/**
 * The first AI scoring after onboarding (10–40 s): a board that bills the lineup, paced steps and
 * a progress line that eases toward the end, above cards waiting to be printed.
 */
export function ScoringStage({ count, since }: { count: number; since: number | null }) {
  const [now, setNow] = useState(() => Date.now());
  const seconds = since === null ? 0 : Math.max(0, (now - since) / 1000);
  // Set once: the bar resumes where it was after a view switch, then runs on its own.
  const [resumeAt] = useState(() => Math.floor(seconds));
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(Date.now());
    }, 500);
    return () => {
      window.clearInterval(timer);
    };
  }, []);
  const steps = stepsFor(count);
  const current = steps.reduce((reached, step, index) => (seconds >= step.at ? index : reached), 0);
  const label = steps[current]?.label ?? "";

  return (
    <div data-testid="scoring-stage" className="flex animate-rise flex-col">
      <div className="flex flex-col gap-4 rounded-card bg-ink px-5 py-5 text-paper sm:px-6">
        <p role="status" aria-live="polite">
          <SplitFlap
            key={label}
            text={label.toUpperCase()}
            spoken={label}
            className="block min-h-8 font-bill text-bill-md sm:min-h-10 sm:text-bill-lg"
          />
        </p>
        <div className="h-1 overflow-hidden rounded-pill bg-ink-soft" aria-hidden="true">
          <div
            className="h-full origin-left animate-progress rounded-pill bg-accent"
            // Resume where the bar was after a view switch.
            style={{ animationDelay: `-${String(resumeAt)}s` }}
          />
        </div>
        <p className="flex items-center gap-2 text-muted-on-ink">
          <span aria-hidden="true" className="relative flex size-2.5">
            <span className="absolute inline-flex size-full animate-ping rounded-pill bg-accent opacity-60" />
            <span className="relative inline-flex size-2.5 rounded-pill bg-accent" />
          </span>
          Step {String(current + 1)} of {String(steps.length)} · usually under half a minute
        </p>
      </div>
      <ol className="lineup-print flex flex-col" aria-hidden="true">
        <EventCardSkeleton />
        <EventCardSkeleton />
        <EventCardSkeleton />
      </ol>
    </div>
  );
}
