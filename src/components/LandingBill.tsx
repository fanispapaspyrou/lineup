import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

const INTERESTS = ["AI", "Robotics", "Startups", "Design"] as const;
type Interest = (typeof INTERESTS)[number];

interface SampleAct {
  id: string;
  title: string;
  where: string;
  /** Score when none of the picked interests fit. */
  base: number;
  fit: Partial<Record<Interest, number>>;
  why: Partial<Record<Interest, string>>;
}

// Synthetic, labelled as a sample on the page. Listed in scouted order: the bill re-sorts it.
const SAMPLE: SampleAct[] = [
  {
    id: "meetup",
    title: "Agents in production meetup",
    where: "Athens, 4 Feb",
    base: 3,
    fit: { AI: 6, Startups: 5, Robotics: 4 },
    why: {},
  },
  {
    id: "design",
    title: "Interface design conference",
    where: "Lisbon, 6–7 Mar",
    base: 2,
    fit: { Design: 8, Startups: 4 },
    why: { Design: "Design is your focus, and travel grants cover the flight from Athens." },
  },
  {
    id: "sprint",
    title: "48-hour AI build sprint",
    where: "Online, 15–17 Jan",
    base: 3,
    fit: { AI: 9, Startups: 6 },
    why: { AI: "AI is your top interest, and it's online, so you can join from Athens." },
  },
  {
    id: "fellowship",
    title: "Founder fellowship, spring cohort",
    where: "Remote, apply by 20 Jan",
    base: 3,
    fit: { Startups: 9, AI: 5, Design: 4 },
    why: { Startups: "You want to start a company this year, and it's fully remote." },
  },
  {
    id: "robotics",
    title: "Autonomous robotics cup",
    where: "Athens, apply by 31 Jan",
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

type Scores = Record<string, Scored>;

function scoreAll(picks: readonly Interest[]): Scores {
  return Object.fromEntries(SAMPLE.map((act) => [act.id, scoreFor(act, picks)]));
}

function orderBy(scores: Scores | null): string[] {
  const ids = SAMPLE.map((act) => act.id);
  if (scores === null) return ids;
  // Ties keep scouted order, so a re-score never shuffles equal rows.
  return ids.sort((a, b) => (scores[b]?.score ?? 0) - (scores[a]?.score ?? 0));
}

type Tier = "raw" | "headliner" | "support" | "low";

function tierOf(scored: Scored | undefined): Tier {
  if (scored === undefined) return "raw";
  if (scored.score >= 8) return "headliner";
  return scored.score >= 5 ? "support" : "low";
}

const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Counts from the last shown value to the new one, so a re-score reads as a result arriving. It
 * starts at 0 (no placeholder) and, in the intro, waits `delay` ms so it counts as its row prints.
 */
function Numeral({ value, delay = 0 }: { value: number | undefined; delay?: number }) {
  const [shown, setShown] = useState(0);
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

  return <>{shown}</>;
}

const NUMERAL_SIZE: Record<Tier, string> = {
  raw: "text-bill-lg text-muted-on-ink",
  headliner: "text-bill-2xl text-accent sm:text-bill-3xl",
  support: "text-bill-lg text-paper",
  low: "text-bill-lg text-muted-on-ink",
};

const TITLE_SIZE: Record<Tier, string> = {
  raw: "text-bill-md text-paper",
  headliner: "text-bill-lg text-paper sm:text-bill-xl",
  support: "text-bill-md text-paper",
  low: "text-bill-md text-muted-on-ink",
};

// Font size and colour resize the row in place; FLIP (useFlip) handles the change of position.
const RESIZE =
  "transition-[font-size,line-height,color] duration-500 ease-out motion-reduce:transition-none";

/**
 * The landing's sample bill. It prints the scouted rows unsorted, counts their scores in, then
 * re-bills them: rows move to their rank first, then headliners grow. Picking interests re-runs it.
 */
export function LandingBill({ canStart }: { canStart: boolean }) {
  const [picks, setPicks] = useState<Interest[]>(DEFAULT_PICKS);
  // Three lagged views of the same scores, so each change reads as its own step.
  const [shownScores, setShownScores] = useState<Scores | null>(null);
  const [orderScores, setOrderScores] = useState<Scores | null>(null);
  const [tierScores, setTierScores] = useState<Scores | null>(null);
  // Last reason each row showed, kept so a headliner losing its billing folds the line away.
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [started, setStarted] = useState(false);
  // True only for the untouched intro: there each score counts as its row prints.
  const [intro, setIntro] = useState(false);
  const timers = useRef<number[]>([]);
  const figure = useRef<HTMLElement>(null);
  const list = useRef<HTMLOListElement>(null);
  // Row tops measured right before a reorder, where they are drawn now (mid-resize included).
  const firstTops = useRef<Map<string, number> | null>(null);
  const order = orderBy(orderScores);
  const orderKey = order.join();

  // FLIP: rows resize after they move, so positions are measured at the moment of the reorder,
  // not remembered from the last one (the shared useFlip assumes rows never change height).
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
      // Stop an in-flight slide first: its transform would be counted twice.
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
      const bill = () => {
        setTierScores(scores);
        setReasons((previous) => {
          const merged = { ...previous };
          for (const [id, scored] of Object.entries(scores))
            if (scored.why !== undefined) merged[id] = scored.why;
          return merged;
        });
      };
      if (prefersReducedMotion()) {
        setShownScores(scores);
        setOrderScores(scores);
        bill();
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
      at(delays.tier, bill);
    },
    [clearTimers, captureTops],
  );

  // Start the intro once the page hands over (canStart) and the bill is on screen, so a phone
  // visitor who scrolls still sees it.
  useEffect(() => {
    const node = figure.current;
    if (node === null || started || !canStart) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setStarted(true);
          setIntro(true);
          run(DEFAULT_PICKS, { count: 0, order: 1350, tier: 1800 });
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
      ? "Alex's lineup"
      : shownScores !== null
        ? "Scoring for Alex"
        : "Scouted today";

  return (
    <figure
      ref={figure}
      className="flex flex-col rounded-card bg-ink p-4 text-paper shadow-toast sm:p-7"
    >
      <figcaption className="flex flex-col gap-4 pb-4">
        <span className="flex items-baseline justify-between gap-4 text-muted-on-ink">
          <span className="font-semibold text-paper" aria-live="polite">
            {phase}
          </span>
          <span>Sample</span>
        </span>
        <span className="flex flex-wrap items-center gap-1.5 sm:gap-2">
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
                className={`inline-flex min-h-11 items-center rounded-pill border px-3 font-semibold sm:px-4 transition-[background-color,border-color,color,scale] duration-150 ease-out active:scale-97 ${
                  on
                    ? "border-accent bg-accent text-ink"
                    : "border-paper/30 text-paper hover:border-paper/60"
                }`}
              >
                {interest}
              </button>
            );
          })}
        </span>
      </figcaption>
      <ol ref={list} className="flex flex-col">
        {order.map((id) => {
          const scouted = SAMPLE.findIndex((candidate) => candidate.id === id);
          const printDelay = 120 + scouted * 90;
          const act = SAMPLE[scouted];
          if (act === undefined) return null;
          const tier = tierOf(tierScores?.[id]);
          const open = tier === "headliner" && tierScores?.[id]?.why !== undefined;
          return (
            <li
              key={id}
              data-flip-id={id}
              className={`flex gap-4 border-t border-paper/20 py-4 first:border-paper ${
                started ? "animate-bill" : "opacity-0"
              }`}
              // Keyed on scouted position, so a reorder never re-times a print still running.
              style={{ animationDelay: `${String(printDelay)}ms` }}
            >
              <span
                className={`w-12 shrink-0 font-bill leading-numeral tabular-nums sm:w-16 ${RESIZE} ${NUMERAL_SIZE[tier]}`}
              >
                <Numeral
                  value={shownScores?.[id]?.score}
                  // In the intro each score counts as its row prints; re-scores count at once.
                  delay={intro ? printDelay : 0}
                />
              </span>
              <span className="flex min-w-0 flex-col gap-1">
                <span className={`font-bill ${RESIZE} ${TITLE_SIZE[tier]}`}>{act.title}</span>
                <span className="text-muted-on-ink">{act.where}</span>
                <span
                  className={`grid transition-[grid-template-rows,opacity] duration-500 ease-out motion-reduce:transition-none ${
                    open ? "rows-open opacity-100" : "rows-collapsed opacity-0"
                  }`}
                >
                  <span className="overflow-hidden">
                    <span className="block pt-1 text-paper" aria-hidden={!open}>
                      {reasons[id] ?? ""}
                    </span>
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
