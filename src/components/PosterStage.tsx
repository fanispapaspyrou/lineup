import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  BILLED,
  flyFrom,
  measure,
  posterTitle,
  rebill,
  reducedMotion,
  season,
  tierOf,
  type Landing,
} from "../lib/poster.ts";
import type { FeedEvent, PosterTitle } from "../shared/api.ts";

gsap.registerPlugin(useGSAP);

/** Titles billed while waiting: nine billed acts and nine in small print. */
const WAITING_TITLES = 18;
const SHUFFLE_MS = 2400;
const READ_MS = 700;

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

const TIER_CLASS: Record<number, string> = {
  0: "poster-t0",
  1: "poster-t1",
  2: "poster-t2",
  3: "poster-t3",
};

interface PosterStageProps {
  /** The candidates being checked, best guess first. */
  titles: PosterTitle[];
  /** When the scoring started (ms). */
  since: number;
  /** Candidates checked in all, for the step line. */
  count: number;
  /** "Athens · Online". */
  place: string;
  /** The scored lineup, best first, once it lands: the poster re-bills it, then hands off. */
  final: FeedEvent[] | null;
  /** The billed titles' positions, keyed by event id, for the cards to fly from. */
  onDone: (landing: Map<number, Landing>) => void;
}

/**
 * The first AI scoring as a festival poster that prints itself: the candidates being checked are
 * billed and keep re-billing while a highlight reads them one by one. When the scores land the
 * real lineup takes the billing in score order, the headliner is stamped, and every title flies
 * into its card in the feed (AppHome runs that last step with `flyIntoCards`).
 */
export function PosterStage({ titles, since, count, place, final, onDone }: PosterStageProps) {
  const root = useRef<HTMLDivElement>(null);
  const [still] = useState(reducedMotion);
  // Set once: the progress line resumes where it was after a view switch, then runs on its own.
  const [resumeAt] = useState(() => Math.floor((Date.now() - since) / 1000));
  const [order, setOrder] = useState<number[]>(() =>
    titles.slice(0, WAITING_TITLES).map((title) => title.id),
  );
  const [names, setNames] = useState(
    () => new Map(titles.map((title) => [title.id, posterTitle(title.title)])),
  );
  const [ranked, setRanked] = useState<Map<number, number> | null>(null);
  const [reading, setReading] = useState<number | null>(null);
  const before = useRef<Map<string, Landing> | null>(null);
  const bar = useRef<HTMLDivElement>(null);
  // The poster's height and the progress line's fill just before the lineup re-bills, so the
  // poster eases to its new size and the line finishes from where it was.
  const settleFrom = useRef<{ height: number; fill: number } | null>(null);
  const finished = useRef(false);
  const orderRef = useRef(order);
  useLayoutEffect(() => {
    orderRef.current = order;
  }, [order]);
  const onDoneRef = useRef(onDone);
  // The parent rebuilds the lineup array on every render: the reveal starts once, when it lands,
  // and reads the latest lineup from here.
  const finalRef = useRef(final);
  const landed = final !== null;
  useLayoutEffect(() => {
    onDoneRef.current = onDone;
    finalRef.current = final;
  });

  const items = () => [...(root.current?.querySelectorAll<HTMLElement>("[data-poster-id]") ?? [])];

  // The poster prints: rules and lines drop in, one after another.
  const print = useRef<gsap.core.Tween | null>(null);
  useGSAP(
    () => {
      if (still) return;
      print.current = gsap.fromTo(
        ".poster-print",
        { opacity: 0, y: 16, clipPath: "inset(0% 0% 100% 0%)" },
        {
          opacity: 1,
          y: 0,
          clipPath: "inset(0% 0% 0% 0%)",
          duration: 0.6,
          ease: "power3.out",
          stagger: 0.035,
          clearProps: "clipPath,transform",
        },
      );
    },
    { scope: root },
  );

  // While waiting: re-bill every few seconds and read the titles one by one.
  useEffect(() => {
    if (still || ranked !== null || order.length < 2) return;
    const shuffle = window.setInterval(() => {
      // A re-bill mid-print would freeze the unprinted acts: finish the print first.
      print.current?.progress(1);
      before.current = measure(items());
      setOrder((current) => rebill(current));
    }, SHUFFLE_MS);
    const read = window.setInterval(() => {
      const current = orderRef.current;
      setReading(current[Math.floor(Math.random() * current.length)] ?? null);
    }, READ_MS);
    return () => {
      window.clearInterval(shuffle);
      window.clearInterval(read);
    };
  }, [still, ranked, order.length]);

  // Any change of billing flies the titles to their new places.
  useLayoutEffect(() => {
    const from = before.current;
    if (from === null) return;
    before.current = null;
    const ranking = ranked !== null;
    flyFrom(items(), from, {
      duration: ranking ? 0.85 : 0.9,
      ease: "power3.inOut",
      ...(ranking ? { stagger: 0.03 } : {}),
    });
    const settle = settleFrom.current;
    if (ranking && settle !== null) {
      settleFrom.current = null;
      const poster = root.current;
      if (poster !== null && settle.height > 0) {
        gsap.fromTo(
          poster,
          { height: settle.height },
          {
            height: poster.offsetHeight,
            duration: 0.85,
            ease: "power3.inOut",
            clearProps: "height",
          },
        );
      }
      if (bar.current !== null) {
        gsap.fromTo(
          bar.current,
          { scaleX: settle.fill },
          { scaleX: 1, duration: 0.8, ease: "power2.out" },
        );
      }
    }
    if (ranking) {
      gsap.fromTo(
        root.current?.querySelectorAll(".poster-stamp") ?? [],
        { opacity: 0, scale: 1.8 },
        { opacity: 1, scale: 1, duration: 0.4, delay: 0.75, stagger: 0.05, ease: "back.out(2)" },
      );
    }
  }, [order, ranked]);

  // The scores landed: the rest leave, the real lineup takes the billing, then hand off.
  useEffect(() => {
    const scored = finalRef.current;
    if (!landed || scored === null || finished.current) return;
    const lineup = scored.slice(0, BILLED);
    const finish = () => {
      if (finished.current) return;
      finished.current = true;
      const landing = new Map<number, Landing>();
      const names = root.current?.querySelectorAll<HTMLElement>(".poster-name") ?? [];
      for (const [id, spot] of measure(names)) landing.set(Number(id), spot);
      onDoneRef.current(landing);
    };
    if (still || lineup.length === 0) {
      finish();
      return;
    }
    print.current?.progress(1);
    const keep = new Set(lineup.map((event) => String(event.id)));
    const leaving = items().filter((element) => !keep.has(element.dataset.posterId ?? ""));
    gsap.to(leaving, { opacity: 0, y: -10, duration: 0.3, stagger: 0.01, ease: "power2.in" });
    const rebilled = gsap.delayedCall(0.35, () => {
      // A re-bill mid-print would freeze the unprinted acts: finish the print first.
      print.current?.progress(1);
      before.current = measure(items());
      const line = bar.current;
      settleFrom.current = {
        height: root.current?.offsetHeight ?? 0,
        fill: line === null ? 0 : new DOMMatrix(getComputedStyle(line).transform).a,
      };
      setReading(null);
      setNames((current) => {
        const next = new Map(current);
        for (const event of lineup) next.set(event.id, posterTitle(event.title));
        return next;
      });
      setRanked(new Map(lineup.map((event) => [event.id, event.score])));
      setOrder(lineup.map((event) => event.id));
    });
    const handOff = gsap.delayedCall(0.35 + 0.85 + 0.3 + 0.75, finish);
    return () => {
      rebilled.kill();
      handOff.kill();
    };
  }, [landed, still]);

  const tiers: number[][] = [[], [], [], []];
  order.forEach((id, index) => tiers[tierOf(index)]?.push(id));
  const headliner = ranked === null ? null : (order[0] ?? null);

  return (
    <div
      ref={root}
      data-testid="scoring-stage"
      className="poster relative flex flex-col gap-5 overflow-hidden rounded-card bg-ink px-5 pb-5 pt-6 text-paper sm:gap-6 sm:px-8 sm:pt-8"
    >
      <StepAnnouncer since={since} count={count} />
      <div className="poster-print flex items-baseline justify-between gap-4 text-muted-on-ink">
        <span className="font-semibold uppercase tracking-widest">Lineup presents</span>
        <Clock since={since} />
      </div>
      <div className="poster-print flex flex-col items-center gap-1 border-y-3 border-paper py-4 text-center">
        <span className="poster-place font-bill uppercase">{place}</span>
        <span className="font-semibold uppercase tracking-widest text-accent">
          {season(new Date(since))}
        </span>
      </div>

      <div aria-hidden="true" className="flex flex-col items-center gap-3 text-center">
        {tiers.map((ids, tier) =>
          ids.length === 0 ? null : (
            <p
              key={tier}
              className={`flex flex-wrap items-baseline justify-center ${tier < 2 ? "gap-x-5 gap-y-1" : "gap-x-4 gap-y-1"}`}
            >
              {ids.map((id) => {
                const score = ranked?.get(id);
                return (
                  <span
                    key={id}
                    data-poster-id={id}
                    className={`poster-print poster-act ${TIER_CLASS[tier] ?? ""} ${
                      reading === id ? "is-reading" : ""
                    } ${headliner === id ? "text-accent" : ""}`}
                  >
                    {score !== undefined && tier < 3 && (
                      <span className="poster-stamp">{score}</span>
                    )}
                    <span className="poster-name">{names.get(id)}</span>
                  </span>
                );
              })}
            </p>
          ),
        )}
      </div>

      <div className="poster-print mt-auto flex flex-col gap-3">
        <div className="h-1 overflow-hidden rounded-pill bg-ink-soft">
          <div
            ref={bar}
            className={`h-full origin-left rounded-pill bg-accent ${ranked === null ? "animate-progress" : ""}`}
            // Resume where the bar was after a view switch.
            style={{ animationDelay: `-${String(resumeAt)}s` }}
          />
        </div>
        <div className="flex min-h-11 items-center justify-between gap-4 text-muted-on-ink">
          <p className="min-w-0 truncate" aria-hidden="true">
            {ranked !== null && headliner !== null ? (
              <>
                Your headliner:{" "}
                <span className="font-semibold text-paper">{names.get(headliner)}</span>
              </>
            ) : reading !== null ? (
              <>
                Reading <span className="font-semibold text-paper">{names.get(reading)}</span>
              </>
            ) : (
              "Billing your lineup · usually under half a minute"
            )}
          </p>
        </div>
      </div>
    </div>
  );
}
