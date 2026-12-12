import { useLayoutEffect, useRef, useState } from "react";
import { LINE_ORDER, LINES, lineOf, type LineId } from "../lib/lines.ts";
import { billing } from "../lib/ticket.ts";
import type { FeedEvent } from "../shared/api.ts";

const DAY_MS = 86_400_000;
const SPAN_DAYS = 56;
/** Stations closer than this many pixels share a stop: they stack above the line like a branch. */
const CLUSTER_PX = 30;
/** Pixels between stacked stations. */
const STEP = 30;
const LABEL_LIMIT = 4;

interface Station {
  event: FeedEvent;
  /** 0–1 along the line. */
  at: number;
  /** Steps above the line: 0 on it, 1 one stop up, … */
  offset: number;
  /** Matches that share this stop but found no room; the ticket wall below still lists them. */
  more: number;
}

function startOfToday(): number {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
}

/** Where on the line an event sits, or why it doesn't. */
function placeOf(event: FeedEvent, from: number): number | "later" | null {
  if (event.startsAt === null) return null;
  const start = Date.parse(event.startsAt);
  const end = event.endsAt === null ? start : Date.parse(event.endsAt);
  if (Number.isNaN(start)) return null;
  // Already running and not over: it sits at today.
  if (start < from) return end >= from ? 0 : null;
  const days = (start - from) / DAY_MS;
  return days > SPAN_DAYS ? "later" : days / SPAN_DAYS;
}

/**
 * Places the stations on a line `width` px wide. Close stations (in pixels, so phones stack sooner)
 * stack upwards, best first, at most `maxStack` deep; the rest count as "+N" on their stop.
 */
function stationsOf(events: readonly FeedEvent[], from: number, width: number, maxStack: number) {
  const placed: Station[] = [];
  let later = 0;
  const sorted = events
    .map((event) => ({ event, at: placeOf(event, from) }))
    .filter((entry): entry is { event: FeedEvent; at: number | "later" } => entry.at !== null);
  for (const entry of sorted) {
    if (entry.at === "later") later += 1;
  }
  const onLine = sorted
    .filter((entry): entry is { event: FeedEvent; at: number } => entry.at !== "later")
    // Best first, so the strongest match of a cluster keeps the spot on the line.
    .sort((a, b) => b.event.score - a.event.score || a.at - b.at);
  for (const entry of onLine) {
    const near = placed.filter((station) => Math.abs(station.at - entry.at) * width < CLUSTER_PX);
    const taken = new Set(near.map((station) => station.offset));
    let offset = 0;
    while (taken.has(offset)) offset += 1;
    if (offset < maxStack) {
      placed.push({ event: entry.event, at: entry.at, offset, more: 0 });
    } else {
      const host = near.find((station) => station.offset === maxStack - 1) ?? near[0];
      if (host !== undefined) host.more += 1;
    }
  }
  // Date order, so the stations read (and tab) left to right.
  placed.sort((a, b) => a.at - b.at || a.offset - b.offset);
  return { stations: placed, later, total: onLine.length };
}

const dayLabel = (date: Date) =>
  new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" }).format(date);

/** `weeks` whole weeks after `from`, by the calendar (a 7×24 h step drifts across a clock change). */
function weeksAfter(from: number, weeks: number): Date {
  const start = new Date(from);
  return new Date(start.getFullYear(), start.getMonth(), start.getDate() + weeks * 7);
}

/**
 * Station look: size follows the score and the ring takes the line colour. An 8+ is an
 * interchange: amber, with a second ring. Going fills the station.
 */
function stationLook(event: FeedEvent): {
  size: number;
  fill: string;
  dashed: boolean;
  interchange: boolean;
} {
  const bill = billing(event);
  const interchange = bill !== "pencilled" && event.score >= 8;
  if (bill === "pencilled")
    return { size: 14, fill: "var(--color-ground)", dashed: true, interchange };
  if (event.status === "going")
    return { size: interchange ? 20 : 18, fill: "var(--color-fg)", dashed: false, interchange };
  if (interchange) return { size: 20, fill: "var(--color-accent)", dashed: false, interchange };
  if (event.score >= 6)
    return { size: 18, fill: "var(--color-ground)", dashed: false, interchange };
  return { size: 12, fill: "var(--color-ground)", dashed: false, interchange };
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
 * The next eight weeks as your metro line: today on the left, every opportunity a station on its
 * start date. Bigger stations fit you better; tap one to open it. A legend underneath counts each
 * line, so what's in the lineup reads at a glance.
 */
export function RouteLine({
  events,
  onOpen,
}: {
  events: readonly FeedEvent[];
  onOpen: (event: FeedEvent) => void;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const from = startOfToday();
  const wide = width >= 640;
  const { stations, later, total } =
    width > 0
      ? stationsOf(events, from, width, wide ? 2 : 1)
      : { stations: [], later: 0, total: 0 };

  // Labels for the best stations on the line (one on phones), below it where nothing stacks;
  // above it only where no stacked station is in the way.
  const labels = new Map<number, { side: "above" | "below"; dx: number; width: number }>();
  {
    const boxes: { side: "above" | "below"; left: number; right: number }[] = [];
    const candidates = stations
      .filter(
        (station) =>
          station.offset === 0 &&
          billing(station.event) !== "pencilled" &&
          station.event.score >= 6,
      )
      .sort((a, b) => b.event.score - a.event.score || a.at - b.at)
      .slice(0, wide ? LABEL_LIMIT : 1);
    for (const station of candidates) {
      const x = station.at * width;
      const estimate = Math.min(station.event.title.length * 8.4 + 30, width);
      const left = Math.min(Math.max(x - 12, 0), width - estimate);
      const right = left + estimate;
      const stackedAbove = stations.some((other) => {
        const otherX = other.at * width;
        return other.offset > 0 && otherX > left - 20 && otherX < right + 20;
      });
      const preferred: ("above" | "below")[] =
        stackedAbove || !wide ? ["below"] : ["below", "above"];
      const side = preferred.find((candidate) =>
        boxes.every(
          (box) => box.side !== candidate || box.right + 16 < left || box.left > right + 16,
        ),
      );
      if (side !== undefined) {
        boxes.push({ side, left, right });
        labels.set(station.event.id, { side, dx: left - x, width: estimate });
      }
    }
  }

  const counts = new Map<LineId, number>();
  for (const station of stations) {
    const id = lineOf(station.event.type).id;
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  const weeks = Array.from({ length: SPAN_DAYS / 7 + 1 }, (_, index) => index);

  return (
    <section aria-label="Your next eight weeks" className="flex flex-col gap-4">
      <div className="relative h-32 sm:h-36">
        {/* Inset a little, so a station on today or on the last day never pokes past the page edge. */}
        <div ref={ref} className="absolute inset-x-3 inset-y-0">
          {/* The line itself, with week ticks and dates underneath. */}
          <div
            aria-hidden="true"
            className="absolute inset-x-0 top-1/2 h-[3px] -translate-y-1/2 rounded-pill bg-accent"
          />
          {weeks.map((week) => (
            <div
              key={week}
              aria-hidden="true"
              className={`absolute bottom-0 top-1/2 flex flex-col ${week === 0 ? "items-start" : week === weeks.length - 1 ? "items-end -translate-x-full" : "items-center -translate-x-1/2"} ${week % 4 !== 0 ? "max-sm:hidden" : ""} ${week % 2 === 1 ? "max-lg:hidden" : ""}`}
              style={{ left: `${String((week * 7 * 100) / SPAN_DAYS)}%` }}
            >
              <span className="mt-2 h-2 w-px bg-fg/25" />
              <span className="type-data mt-auto whitespace-nowrap text-dim">
                {week === 0 ? "Today" : dayLabel(weeksAfter(from, week))}
              </span>
            </div>
          ))}
          {/* Now: where every deadline is read from. */}
          <span
            aria-hidden="true"
            className="absolute left-0 top-1/2 size-3.5 -translate-y-1/2 rounded-pill bg-accent"
          >
            <span className="absolute inset-0 animate-now rounded-pill bg-accent" />
          </span>

          <ol className="contents">
            {stations.map((station) => {
              const look = stationLook(station.event);
              const line = lineOf(station.event.type);
              const label = labels.get(station.event.id);
              const y = -station.offset * STEP;
              return (
                <li
                  key={station.event.id}
                  className="absolute top-1/2"
                  style={{ left: `${String(station.at * 100)}%` }}
                >
                  {station.offset !== 0 && (
                    <span
                      aria-hidden="true"
                      className="absolute left-0 w-[3px] -translate-x-1/2"
                      style={{
                        background: line.color,
                        top: `${String(y)}px`,
                        height: `${String(-y)}px`,
                      }}
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      onOpen(station.event);
                    }}
                    aria-haspopup="dialog"
                    // The ticket wall below lists every one of these in order; keep the strip out
                    // of the tab order so the keyboard reaches the filters and tickets first.
                    tabIndex={-1}
                    aria-label={`${station.event.title}, ${billing(station.event) === "pencilled" ? "score pending" : `score ${String(station.event.score)}`}`}
                    title={station.event.title}
                    className="absolute grid size-11 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-pill transition-[scale] duration-150 ease-out hover:scale-115 active:scale-95"
                    style={{ top: `${String(y)}px` }}
                  >
                    <span
                      aria-hidden="true"
                      className="block rounded-pill"
                      style={{
                        width: look.size,
                        height: look.size,
                        background: look.fill,
                        border: `3px ${look.dashed ? "dashed" : "solid"} ${line.color}`,
                        ...(look.interchange
                          ? {
                              boxShadow: `0 0 0 3px var(--color-ground), 0 0 0 6px ${line.color}`,
                            }
                          : {}),
                      }}
                    />
                    {station.event.status === "saved" && (
                      <span
                        aria-hidden="true"
                        className="absolute right-0.5 top-0.5 size-2.5 rounded-pill border-2 border-ground bg-fg"
                      />
                    )}
                  </button>
                  {station.more > 0 && (
                    <span
                      aria-hidden="true"
                      className="type-data pointer-events-none absolute left-4 whitespace-nowrap text-dim"
                      style={{ top: `${String(y - 30)}px` }}
                    >
                      +{station.more}
                    </span>
                  )}
                  {label !== undefined && (
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none absolute whitespace-nowrap font-semibold ${label.side === "above" ? "-translate-y-full" : ""}`}
                      style={{
                        left: `${String(label.dx)}px`,
                        top: label.side === "above" ? `${String(y - 20)}px` : `${String(y + 20)}px`,
                        maxWidth: `${String(label.width)}px`,
                      }}
                    >
                      <span className="block truncate">
                        <span className="type-data mr-1.5 text-accent-text">
                          {station.event.score}
                        </span>
                        {station.event.title}
                      </span>
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        </div>
      </div>

      {/* The summary: how this stretch splits by line, as one bar and its counts. */}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <p className="type-data text-fg">
          {total} in 8 weeks
          {later > 0 && <span className="text-dim"> · {later} later</span>}
        </p>
        {total > 0 && (
          <div
            aria-hidden="true"
            className="flex h-2 w-28 overflow-hidden rounded-pill bg-fg/10 sm:w-40"
          >
            {LINE_ORDER.map((id) => {
              const count = counts.get(id) ?? 0;
              return count === 0 ? null : (
                <span
                  key={id}
                  className={LINES[id].dot}
                  style={{ width: `${String((count * 100) / total)}%` }}
                />
              );
            })}
          </div>
        )}
        <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-dim">
          {LINE_ORDER.map((id) => {
            const count = counts.get(id) ?? 0;
            return count === 0 ? null : (
              <li key={id} className="flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className={`h-[3px] w-3.5 shrink-0 rounded-pill ${LINES[id].dot}`}
                />
                {LINES[id].label}
                <span className="type-data text-fg">{count}</span>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
