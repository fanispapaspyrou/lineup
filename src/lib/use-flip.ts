import { useLayoutEffect, useRef } from "react";

/**
 * Slides list items from their old position to the new one when the order changes (FLIP), so the
 * wall visibly re-sorts when LLM scores land. Items carry `data-flip-id`; reduced motion skips it.
 */
export function useFlip<T extends HTMLElement>(orderKey: string) {
  const container = useRef<T>(null);
  const previous = useRef(new Map<string, { x: number; y: number }>());

  useLayoutEffect(() => {
    const root = container.current;
    if (root === null) {
      previous.current = new Map();
      return;
    }
    const items = [...root.querySelectorAll<HTMLElement>("[data-flip-id]")];
    const next = new Map<string, { x: number; y: number }>();
    for (const item of items) {
      // Page offsets, so a ticket moving between the headliner row and the grid still slides.
      const box = item.getBoundingClientRect();
      next.set(item.dataset.flipId ?? "", {
        x: box.left + window.scrollX,
        y: box.top + window.scrollY,
      });
    }
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!reduce) {
      for (const item of items) {
        const before = previous.current.get(item.dataset.flipId ?? "");
        const now = next.get(item.dataset.flipId ?? "");
        if (before === undefined || now === undefined) continue;
        const dx = before.x - now.x;
        const dy = before.y - now.y;
        if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
        item.animate(
          [{ transform: `translate(${String(dx)}px, ${String(dy)}px)` }, { transform: "none" }],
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
