import gsap from "gsap";

/** Where a score stood on the scoring panel: the event's card picks it up from here. */
export interface Landing {
  left: number;
  top: number;
  width: number;
}

const REDUCED = "(prefers-reduced-motion: reduce)";
export const reducedMotion = () => window.matchMedia(REDUCED).matches;

/** Each score's place on the page, keyed by its event. */
export function measure(elements: Iterable<HTMLElement>): Map<number, Landing> {
  const out = new Map<number, Landing>();
  for (const element of elements) {
    const { left, top, width } = element.getBoundingClientRect();
    out.set(Number(element.dataset.posterId), { left, top, width });
  }
  return out;
}

/**
 * The hand-off: each score in `list` flies from its place on the panel into its card, and the words
 * fade up after it. Cards the panel didn't show just rise in.
 */
export function flyIntoCards(list: HTMLElement, landing: Map<number, Landing>): void {
  if (reducedMotion()) return;
  const cards = [...list.querySelectorAll<HTMLElement>("li[data-event-id]")].slice(0, 12);
  cards.forEach((card, index) => {
    const mark = card.querySelector<HTMLElement>("[data-score-mark]");
    const from = landing.get(Number(card.dataset.eventId));
    if (mark === null || from === undefined) {
      gsap.fromTo(
        card,
        { opacity: 0, y: 18 },
        {
          opacity: 1,
          y: 0,
          duration: 0.5,
          delay: 0.25 + index * 0.05,
          ease: "power3.out",
          clearProps: "opacity,transform",
        },
      );
      return;
    }
    const to = mark.getBoundingClientRect();
    gsap.fromTo(
      mark,
      {
        x: from.left - to.left,
        y: from.top - to.top,
        scale: from.width / to.width,
        transformOrigin: "0 0",
        zIndex: 5,
      },
      {
        x: 0,
        y: 0,
        scale: 1,
        duration: 0.8,
        delay: index * 0.04,
        ease: "power3.inOut",
        clearProps: "transform,zIndex",
      },
    );
    gsap.fromTo(
      card.querySelectorAll<HTMLElement>("[data-fly-part]"),
      { opacity: 0, y: 10 },
      {
        opacity: 1,
        y: 0,
        duration: 0.45,
        delay: 0.5 + index * 0.05,
        stagger: 0.04,
        ease: "power3.out",
        clearProps: "opacity,transform",
      },
    );
  });
}
