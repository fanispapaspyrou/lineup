import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { LINE_ORDER, LINES, type LineId } from "../lib/lines.ts";

const INTERESTS = ["AI", "Robotics", "Startups", "Design"] as const;
type Interest = (typeof INTERESTS)[number];

interface SampleAct {
  id: string;
  title: string;
  where: string;
  line: LineId;
  /** Score when none of the picked interests fit. */
  base: number;
  fit: Partial<Record<Interest, number>>;
  why: Partial<Record<Interest, string>>;
}

// Synthetic, labelled "Sample" on the page. Listed in scouted order: the line re-sorts it.
const SAMPLE: SampleAct[] = [
  {
    id: "meetup",
    title: "Agents in production meetup",
    where: "Athens · 4 Feb",
    line: "learn",
    base: 3,
    fit: { AI: 6, Startups: 5, Robotics: 4 },
    why: {},
  },
  {
    id: "design",
    title: "Interface design conference",
    where: "Lisbon · 6–7 Mar",
    line: "learn",
    base: 2,
    fit: { Design: 8, Startups: 4 },
    why: { Design: "Design is your focus, and travel grants cover the flight." },
  },
  {
    id: "sprint",
    title: "48-hour AI build sprint",
    where: "Online · 15–17 Jan",
    line: "build",
    base: 3,
    fit: { AI: 9, Startups: 6 },
    why: { AI: "AI is your top interest, and you can join from Athens." },
  },
  {
    id: "fellowship",
    title: "Founder fellowship, spring cohort",
    where: "Remote · apply by 20 Jan",
    line: "fund",
    base: 3,
    fit: { Startups: 9, AI: 5, Design: 4 },
    why: { Startups: "You want to start a company this year, and it's remote." },
  },
  {
    id: "robotics",
    title: "Autonomous robotics cup",
    where: "Athens · apply by 31 Jan",
    line: "build",
    base: 2,
    fit: { Robotics: 8, AI: 5 },
    why: { Robotics: "Your goal is to win a robotics competition this year." },
  },
];

const DEFAULT_PICKS: Interest[] = ["AI", "Robotics"];

interface Scored {
  score: number;
  why: string | undefined;
}
type Scores = Record<string, Scored>;

function scoreFor(act: SampleAct, picks: readonly Interest[]): Scored {
  let score = act.base;
  let why: string | undefined;
  for (const interest of picks) {
    const fit = act.fit[interest] ?? 0;
    if (fit > score) {
      score = fit;
      why = act.why[interest];
    }
  }
  return { score, why: score >= 8 ? why : undefined };
}

function scoreAll(picks: readonly Interest[]): Scores {
  return Object.fromEntries(SAMPLE.map((act) => [act.id, scoreFor(act, picks)]));
}

function orderBy(scores: Scores | null): string[] {
  const ids = SAMPLE.map((act) => act.id);
  if (scores === null) return ids;
  // Ties keep scouted order, so a re-score never shuffles equal stations.
  return ids.sort((a, b) => (scores[b]?.score ?? 0) - (scores[a]?.score ?? 0));
}

type Tier = "raw" | "top" | "mid" | "low";

function tierOf(scored: Scored | undefined): Tier {
  if (scored === undefined) return "raw";
  if (scored.score >= 8) return "top";
  return scored.score >= 5 ? "mid" : "low";
}

const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Counts from the last shown value to the new one, so a re-score reads as a result arriving. */
function Numeral({ value, delay = 0 }: { value: number | undefined; delay?: number }) {
  const [shown, setShown] = useState<number | null>(null);
  const from = useRef(0);

  useEffect(() => {
    if (value === undefined) return;
    const start = from.current;
    if (start === value || prefersReducedMotion()) {
      from.current = value;
      setShown(value);
      return;
    }
    const began = performance.now() + delay;
    const duration = 600;
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - began) / duration));
      const eased = 1 - (1 - t) ** 3;
      const next = Math.round(start + (value - start) * eased);
      from.current = next;
      setShown(next);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [value, delay]);

  return <>{shown ?? "–"}</>;
}

/** A station: size follows the score, amber marks an 8+, the ring is the line's colour. */
const STATION: Record<Tier, string> = {
  raw: "size-3.5 border-dashed bg-ground",
  top: "size-6 bg-accent",
  mid: "size-5 bg-ground",
  low: "size-3.5 bg-ground opacity-70",
};
const NUMERAL: Record<Tier, string> = {
  raw: "text-dim",
  top: "text-accent",
  mid: "text-fg",
  low: "text-dim",
};
const RESIZE =
  "transition-[width,height,background-color,opacity,color] duration-500 ease-out motion-reduce:transition-none";
/** Stations also grow their interchange ring, so the 8+ double ring eases in instead of popping. */
const STATION_RESIZE =
  "transition-[width,height,background-color,opacity,box-shadow] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none";

/** Source lanes: each line drops from its label, runs across, then joins the bundle. */
function sourcePath(index: number, width: number): string {
  const from = (width * (2 * index + 1)) / 8;
  const to = width / 2 + (index - 1.5) * 9;
  // Inner lines turn first, outer ones later, so no two lines ever cross.
  const lane = index === 1 || index === 2 ? 20 : 38;
  const bottom = 64;
  const r = 10;
  const dir = Math.sign(to - from);
  if (dir === 0) return `M ${String(from)} 0 V ${String(bottom)}`;
  return [
    `M ${String(from)} 0`,
    `V ${String(lane - r)}`,
    `Q ${String(from)} ${String(lane)} ${String(from + dir * r)} ${String(lane)}`,
    `H ${String(to - dir * r)}`,
    `Q ${String(to)} ${String(lane)} ${String(to)} ${String(lane + r)}`,
    `V ${String(bottom)}`,
  ].join(" ");
}

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const node = ref.current;
    if (node === null) return;
    setWidth(node.clientWidth);
    const observer = new ResizeObserver(([entry]) => {
      if (entry !== undefined) setWidth(entry.contentRect.width);
    });
    observer.observe(node);
    return () => {
      observer.disconnect();
    };
  }, []);
  return [ref, width] as const;
}

/**
 * The landing's route diagram. Four lines (what gets scouted for everyone) run into the "You"
 * interchange, where the visitor's interests sit; one amber line leaves it with the sample
 * opportunities as stations, sized and ordered by score. Changing an interest re-scores the line.
 */
export function LandingRoute({ canStart }: { canStart: boolean }) {
  const [picks, setPicks] = useState<Interest[]>(DEFAULT_PICKS);
  // Three lagged views of the same scores, so each change reads as its own step.
  const [shownScores, setShownScores] = useState<Scores | null>(null);
  const [orderScores, setOrderScores] = useState<Scores | null>(null);
  const [tierScores, setTierScores] = useState<Scores | null>(null);
  const [started, setStarted] = useState(false);
  const [intro, setIntro] = useState(false);
  const timers = useRef<number[]>([]);
  const figure = useRef<HTMLElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const [sources, width] = useWidth<HTMLDivElement>();
  const firstTops = useRef<Map<string, number> | null>(null);
  const order = orderBy(orderScores);
  const orderKey = order.join();

  // FLIP: stations move to their new rank from where they are drawn now.
  useLayoutEffect(() => {
    const before = firstTops.current;
    firstTops.current = null;
    const root = list.current;
    if (before === null || root === null || prefersReducedMotion()) return;
    for (const item of root.querySelectorAll<HTMLElement>("[data-flip-id]")) {
      const top = before.get(item.dataset.flipId ?? "");
      if (top === undefined) continue;
      const delta = top - item.getBoundingClientRect().top;
      if (delta === 0) continue;
      item.animate([{ transform: `translateY(${String(delta)}px)` }, { transform: "none" }], {
        id: "flip",
        duration: 450,
        easing: "cubic-bezier(0.2, 0.8, 0.2, 1)",
      });
    }
  }, [orderKey]);

  const captureTops = useCallback(() => {
    const root = list.current;
    if (root === null) return;
    const tops = new Map<string, number>();
    for (const item of root.querySelectorAll<HTMLElement>("[data-flip-id]")) {
      const drawn = item.getBoundingClientRect().top;
      for (const animation of item.getAnimations()) if (animation.id === "flip") animation.cancel();
      tops.set(item.dataset.flipId ?? "", drawn);
    }
    firstTops.current = tops;
  }, []);

  const clearTimers = useCallback(() => {
    for (const id of timers.current) window.clearTimeout(id);
    timers.current = [];
  }, []);

  const run = useCallback(
    (next: readonly Interest[], delays: { count: number; order: number; tier: number }) => {
      clearTimers();
      const scores = scoreAll(next);
      if (prefersReducedMotion()) {
        setShownScores(scores);
        setOrderScores(scores);
        setTierScores(scores);
        return;
      }
      const at = (ms: number, step: () => void) => timers.current.push(window.setTimeout(step, ms));
      at(delays.count, () => {
        setShownScores(scores);
      });
      at(delays.order, () => {
        captureTops();
        setOrderScores(scores);
      });
      at(delays.tier, () => {
        setTierScores(scores);
      });
    },
    [clearTimers, captureTops],
  );

  // Start once the page hands over and the diagram is on screen, so a phone visitor sees it.
  useEffect(() => {
    const node = figure.current;
    if (node === null || started || !canStart) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setStarted(true);
          setIntro(true);
          run(DEFAULT_PICKS, { count: 300, order: 1500, tier: 1900 });
          observer.disconnect();
        }
      },
      { threshold: 0.25 },
    );
    observer.observe(node);
    return () => {
      observer.disconnect();
    };
  }, [started, canStart, run]);

  useEffect(() => clearTimers, [clearTimers]);

  const toggle = (interest: Interest) => {
    const next = picks.includes(interest)
      ? picks.filter((pick) => pick !== interest)
      : INTERESTS.filter((option) => option === interest || picks.includes(option));
    setPicks(next);
    setStarted(true);
    setIntro(false);
    run(next, { count: 0, order: 320, tier: 700 });
  };

  const phase =
    tierScores !== null
      ? "Alex's line"
      : shownScores !== null
        ? "Scoring for Alex"
        : "Scouted today";
  const top = order[0];
  const topWhy = top === undefined ? undefined : tierScores?.[top]?.why;

  return (
    <figure ref={figure} className="flex flex-col">
      <figcaption className="flex items-baseline justify-between gap-4 pb-3">
        <span className="font-semibold" aria-live="polite">
          {phase}
        </span>
        <span className="type-data text-dim">Sample</span>
      </figcaption>

      {/* What is scouted for everyone: four lines, named at the top. */}
      <div ref={sources} className="relative">
        <ul className="grid grid-cols-4 text-center">
          {LINE_ORDER.map((id) => (
            <li key={id} className="flex flex-col items-center px-1">
              <span className={`font-semibold leading-tight ${LINES[id].text}`}>
                {LINES[id].label}
              </span>
            </li>
          ))}
        </ul>
        <svg
          aria-hidden="true"
          className="block h-16 w-full overflow-visible"
          viewBox={`0 0 ${String(Math.max(width, 1))} 64`}
          preserveAspectRatio="none"
        >
          {width > 0 &&
            LINE_ORDER.map((id, index) => {
              const path = sourcePath(index, width);
              return (
                <g key={id}>
                  <path
                    d={path}
                    fill="none"
                    stroke={LINES[id].color}
                    strokeWidth={4}
                    strokeLinecap="round"
                    data-route-path
                  />
                  {/* An opportunity being scouted: a dot running down the line, staggered. A negative begin
                      starts each dot mid-run, so none waits at the SVG origin. */}
                  <circle r={3.5} fill="var(--color-fg)" className="motion-reduce:hidden">
                    <animateMotion
                      dur="2.8s"
                      begin={`${String(-index * 0.7)}s`}
                      repeatCount="indefinite"
                      path={path}
                    />
                  </circle>
                </g>
              );
            })}
        </svg>
      </div>

      {/* The interchange: you. Your interests decide how every station is scored. */}
      <div className="relative z-10 mx-auto flex max-w-full flex-wrap items-center justify-center gap-x-4 gap-y-0 rounded-[1.75rem] border-[3px] border-fg bg-ground px-5 py-0.5 sm:gap-x-5 sm:px-6">
        <span className="type-display text-display-md" aria-hidden="true">
          You
        </span>
        <span className="sr-only">Alex is into:</span>
        {INTERESTS.map((interest) => {
          const on = picks.includes(interest);
          return (
            <button
              key={interest}
              type="button"
              aria-pressed={on}
              onClick={() => {
                toggle(interest);
              }}
              className={`relative inline-flex min-h-11 items-center font-semibold transition-colors duration-150 ease-out ${
                on ? "text-accent-text" : "text-dim hover:text-fg"
              }`}
            >
              {interest}
              <span
                aria-hidden="true"
                className={`absolute inset-x-0 bottom-1.5 h-[3px] rounded-pill bg-accent transition-[opacity,scale] duration-200 ease-out ${
                  on ? "scale-x-100 opacity-100" : "scale-x-0 opacity-0"
                }`}
              />
            </button>
          );
        })}
      </div>

      {/* Your line: it leaves the interchange and turns down along the stations. */}
      <svg aria-hidden="true" className="block h-10 w-full overflow-visible">
        <path
          d={`M ${String(width / 2)} 0 V 8 Q ${String(width / 2)} 20 ${String(width / 2 - 12)} 20 H 32 Q 20 20 20 32 V 40`}
          fill="none"
          stroke="var(--color-accent)"
          strokeWidth={5}
          data-route-path
        />
      </svg>
      <ol ref={list} className="relative flex flex-col">
        <span
          aria-hidden="true"
          className="absolute bottom-7 left-[17.5px] top-0 w-[5px] bg-accent"
        />
        {order.map((id, rank) => {
          const scouted = SAMPLE.findIndex((candidate) => candidate.id === id);
          const act = SAMPLE[scouted];
          if (act === undefined) return null;
          const tier = tierOf(tierScores?.[id]);
          const line = LINES[act.line];
          return (
            <li
              key={id}
              data-flip-id={id}
              className={`relative flex min-h-13 items-start gap-4 py-1.5 transition-opacity duration-500 ${started ? "opacity-100" : "opacity-0"}`}
              style={{ transitionDelay: started && intro ? `${String(scouted * 90)}ms` : "0ms" }}
            >
              <span className="flex w-10 shrink-0 justify-center pt-1">
                <span
                  aria-hidden="true"
                  className={`block rounded-pill border-[3px] ${STATION_RESIZE} ${STATION[tier]}`}
                  style={{
                    borderColor: line.color,
                    // An 8+ is an interchange: a second ring, as on the app's route line. Every
                    // station carries the same two shadows (zero-width when off), so the ring can
                    // grow out smoothly: "none" to a ring can't be interpolated and snaps.
                    boxShadow:
                      tier === "top"
                        ? `0 0 0 3px var(--color-ground), 0 0 0 6px ${line.color}`
                        : `0 0 0 0 var(--color-ground), 0 0 0 0 ${line.color}`,
                  }}
                />
              </span>
              <span
                className={`type-display w-10 shrink-0 text-display-md leading-none tabular-nums ${RESIZE} ${NUMERAL[tier]}`}
              >
                <Numeral value={shownScores?.[id]?.score} delay={intro ? scouted * 90 : 0} />
              </span>
              <span className="flex min-w-0 flex-col">
                <span
                  className={`font-bold leading-tight ${tier === "low" ? "text-dim" : "text-fg"}`}
                >
                  {act.title}
                </span>
                <span className="type-data text-dim">{act.where}</span>
                {/* The top station's reason opens under it: the row grows smoothly (grid rows
                    0fr -> 1fr) so the page below glides down instead of jumping a line. */}
                <span
                  aria-hidden={rank === 0 && topWhy !== undefined ? undefined : true}
                  className="grid transition-[grid-template-rows] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
                  style={{ gridTemplateRows: rank === 0 && topWhy !== undefined ? "1fr" : "0fr" }}
                >
                  <span
                    className={`min-h-0 overflow-hidden text-fg/80 transition-opacity duration-500 motion-reduce:transition-none ${rank === 0 && topWhy !== undefined ? "opacity-100 delay-150" : "opacity-0"}`}
                  >
                    <span className="block pt-1">{tierScores?.[id]?.why}</span>
                  </span>
                </span>
              </span>
            </li>
          );
        })}
      </ol>
    </figure>
  );
}
