import { useEffect, useRef, useState } from "react";
import { EventCardSkeleton } from "./EventCard.tsx";

const GLYPHS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#*+";
/** Tiles per row: the longest step label fits. */
const COLS = 20;
const TICK_MS = 55;

function reducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

const randomGlyph = () => GLYPHS.charAt(Math.floor(Math.random() * GLYPHS.length));

function scrambled(text: string): string {
  let out = "";
  for (let index = 0; index < text.length; index++) {
    out += text.charAt(index) === " " ? " " : randomGlyph();
  }
  return out;
}

/**
 * What a split-flap board shows on its way to `target`: like a station board, only tiles whose
 * letter changed flip through glyphs, landing left to right. Reduced motion shows the target.
 */
function useFlaps(target: string, still: boolean): string {
  const [shown, setShown] = useState(() => (still ? target : scrambled(target)));
  const settleAt = useRef<number[]>([]);
  const last = useRef<string | null>(null);

  useEffect(() => {
    if (still) return;
    const now = performance.now();
    const previous = last.current;
    let changed = 0;
    for (let index = 0; index < target.length; index++) {
      if (previous?.charAt(index) !== target.charAt(index)) {
        settleAt.current[index] = now + 180 + changed * 45;
        changed++;
      }
    }
    last.current = target;
    const timer = window.setInterval(() => {
      const tick = performance.now();
      let next = "";
      let landed = true;
      for (let index = 0; index < target.length; index++) {
        const char = target.charAt(index);
        if (char === " " || tick >= (settleAt.current[index] ?? 0)) {
          next += char;
        } else {
          next += randomGlyph();
          landed = false;
        }
      }
      setShown(next);
      if (landed) window.clearInterval(timer);
    }, TICK_MS);
    return () => {
      window.clearInterval(timer);
    };
  }, [target, still]);

  return still ? target : shown;
}

/** One board row: a tile per character, each flipping when its letter changes. */
function FlapRow({ text, accentFrom }: { text: string; accentFrom?: number }) {
  const still = reducedMotion();
  const shown = useFlaps(text, still);
  const tiles: { key: number; char: string }[] = [];
  for (let index = 0; index < shown.length; index++) {
    tiles.push({ key: index, char: shown.charAt(index) });
  }
  return (
    <span className="grid grid-cols-20 gap-flap" aria-hidden="true">
      {tiles.map(({ key, char }) => (
        <span
          // The column is the tile; the letter in it remounts, so each change plays the flip.
          key={key}
          className={`flap-tile ${accentFrom !== undefined && key >= accentFrom ? "text-accent" : ""}`}
        >
          {char !== " " && (
            <span key={char} className={still ? "" : "animate-flap"}>
              {char}
            </span>
          )}
        </span>
      ))}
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
    { at: 18, label: "Writing why it fits" },
  ];
}

const pad = (text: string) => text.toUpperCase().slice(0, COLS).padEnd(COLS, " ");

function clock(seconds: number): string {
  const whole = Math.floor(seconds);
  return `${String(Math.floor(whole / 60)).padStart(2, "0")}:${String(whole % 60).padStart(2, "0")}`;
}

/**
 * The first AI scoring after onboarding (10–40 s): a split-flap departure board billing the
 * lineup (the current step, then step number and a running clock), a progress line that eases
 * toward the end, and cards waiting to be printed.
 */
export function ScoringStage({ count, since }: { count: number; since: number | null }) {
  const [now, setNow] = useState(() => Date.now());
  const seconds = since === null ? 0 : Math.max(0, (now - since) / 1000);
  // Set once: the bar resumes where it was after a view switch, then runs on its own.
  const [resumeAt] = useState(() => Math.floor(seconds));
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(Date.now());
    }, 250);
    return () => {
      window.clearInterval(timer);
    };
  }, []);
  const steps = stepsFor(count);
  const current = steps.reduce((reached, step, index) => (seconds >= step.at ? index : reached), 0);
  const label = steps[current]?.label ?? "";
  const stepText = `STEP ${String(current + 1)}/${String(steps.length)}`;
  const time = clock(seconds);
  const second = `${stepText}${" ".repeat(COLS - stepText.length - time.length)}${time}`;

  return (
    <div data-testid="scoring-stage" className="flex animate-rise flex-col">
      <div className="flex flex-col gap-4 rounded-card bg-ink px-4 py-5 text-paper sm:px-6">
        <p className="flex items-center gap-2 text-muted-on-ink">
          <span aria-hidden="true" className="relative flex size-2.5">
            <span className="absolute inline-flex size-full animate-ping rounded-pill bg-accent opacity-60" />
            <span className="relative inline-flex size-2.5 rounded-pill bg-accent" />
          </span>
          Now billing · usually under half a minute
        </p>
        <div className="flap-board">
          <p role="status" aria-live="polite" className="sr-only">
            {label}, step {String(current + 1)} of {String(steps.length)}
          </p>
          {/* Inside the board, so the row gap is sized from the board like the tiles. */}
          <div className="flex flex-col gap-flap">
            <FlapRow text={pad(label)} />
            <FlapRow text={second} accentFrom={COLS - time.length} />
          </div>
        </div>
        <div className="h-1 overflow-hidden rounded-pill bg-ink-soft" aria-hidden="true">
          <div
            className="h-full origin-left animate-progress rounded-pill bg-accent"
            // Resume where the bar was after a view switch.
            style={{ animationDelay: `-${String(resumeAt)}s` }}
          />
        </div>
      </div>
      <ol className="lineup-print flex flex-col" aria-hidden="true">
        <EventCardSkeleton />
        <EventCardSkeleton />
        <EventCardSkeleton />
      </ol>
    </div>
  );
}
