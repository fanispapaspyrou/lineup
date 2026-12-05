import { useLayoutEffect, useRef } from "react";

/**
 * Slides list items from their old position to the new one when the order changes (FLIP), so the
 * feed visibly re-sorts when LLM scores land. Items carry `data-flip-id`; reduced motion skips it.
 */
export function useFlip<T extends HTMLElement>(orderKey: string) {
  const container = useRef<T>(null);
  const previous = useRef(new Map<string, number>());

  useLayoutEffect(() => {
    const root = container.current;
    if (root === null) {
      previous.current = new Map();
      return;
    }
    const items = [...root.querySelectorAll<HTMLElement>("[data-flip-id]")];
    const next = new Map<string, number>();
    for (const item of items) next.set(item.dataset.flipId ?? "", item.offsetTop);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!reduce) {
      for (const item of items) {
        const before = previous.current.get(item.dataset.flipId ?? "");
        const now = next.get(item.dataset.flipId ?? "");
        if (before === undefined || now === undefined || before === now) continue;
        item.animate(
          [{ transform: `translateY(${String(before - now)}px)` }, { transform: "none" }],
          {
            duration: 450,
            easing: "cubic-bezier(0.2, 0.8, 0.2, 1)",
          },
        );
      }
    }
    previous.current = next;
  }, [orderKey]);

  return container;
}
