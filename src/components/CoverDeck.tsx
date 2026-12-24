import type { CSSProperties, ReactNode } from "react";
import type { CoverFacts } from "../lib/cover.ts";
import { coverColors } from "../shared/cover-colors.ts";
import { EventCover } from "./EventCover.tsx";

export interface DeckItem {
  id: number;
  type: string;
  title: string;
  /** Drawn on the cover once they are known. */
  facts?: CoverFacts;
  /** Shown in the cover's corner. */
  badge?: ReactNode;
}

/** How many covers show on each side of the front one, at most. */
const SIDE = 2;

/** Places an item left or right of the front one, the short way round. */
function place(index: number, front: number, count: number): number {
  const ahead = (((index - front) % count) + count) % count;
  return ahead > count / 2 ? ahead - count : ahead;
}

/**
 * Covers standing in an arc with one in front. Change `front` or the order and they walk to their
 * new places. With `onPick` each cover is a button.
 */
export function CoverDeck({
  items,
  front,
  onPick,
}: {
  items: readonly DeckItem[];
  /** The id of the cover in front. */
  front: number;
  onPick?: (id: number) => void;
}) {
  const at = Math.max(
    0,
    items.findIndex((item) => item.id === front),
  );
  const lead = items[at];
  if (lead === undefined) return null;
  const { light, deep } = coverColors(lead.type);
  // As many on the left as on the right; only a pair has no other way to show its second cover.
  const side = items.length === 2 ? 1 : Math.min(SIDE, Math.floor((items.length - 1) / 2));
  // A stable order in the document, so a cover changing rank moves instead of being rebuilt.
  const placed = items
    .map((item, index) => ({ item, offset: place(index, at, items.length) }))
    .sort((a, b) => a.item.id - b.item.id);
  return (
    <div className="deck isolate">
      <div
        key={lead.id}
        aria-hidden="true"
        className="deck-glow"
        style={{ background: `linear-gradient(100deg, ${light}, ${deep})` }}
      />
      {placed.map(({ item, offset }) => {
        const distance = Math.abs(offset);
        const shown = distance <= side;
        const face = (
          <>
            <span className="block min-h-0 flex-1">
              <EventCover
                type={item.type}
                badge={item.badge !== undefined}
                {...(item.facts && { facts: item.facts })}
              />
            </span>
            {item.badge !== undefined && (
              <span className="absolute left-3.5 top-3.5">{item.badge}</span>
            )}
            <span className="flex min-h-19 items-center px-4 py-3 text-left text-pretty font-semibold leading-snug tracking-tight text-paper">
              <span className="line-clamp-3">{item.title}</span>
            </span>
          </>
        );
        const shared = {
          "data-poster-id": item.id,
          className: "deck-card",
          style: {
            "--o": offset,
            "--d": distance,
            "--shown": shown ? 1 : 0,
            background: coverColors(item.type).deep,
          } as CSSProperties,
        };
        return onPick === undefined ? (
          <div key={item.id} {...shared}>
            {face}
          </div>
        ) : (
          <button
            key={item.id}
            type="button"
            aria-pressed={offset === 0}
            // Pointer shortcut only: the arrows beside the deck go through it in order.
            tabIndex={-1}
            onClick={() => {
              onPick(item.id);
            }}
            {...shared}
          >
            {face}
          </button>
        );
      })}
    </div>
  );
}
