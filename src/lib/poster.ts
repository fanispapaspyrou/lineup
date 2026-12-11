import gsap from "gsap";

/** Where a billed title sat on the poster: its card title flies from here into the feed. */
export interface Landing {
  left: number;
  top: number;
  fontSize: number;
}

const REDUCED = "(prefers-reduced-motion: reduce)";
export const reducedMotion = () => window.matchMedia(REDUCED).matches;

/** How many acts the reveal bills: a headliner, two co-headliners and six support acts. */
export const BILLED = 9;

/** Poster billing tier by position: headliner, co-headliners, support acts, small print. */
export function tierOf(index: number): 0 | 1 | 2 | 3 {
  if (index === 0) return 0;
  if (index < 3) return 1;
  if (index < BILLED) return 2;
  return 3;
}

/** A title short enough to bill: no emoji, the part before a subtitle, at most 34 characters. */
export function posterTitle(title: string): string {
  let text = title
    .replace(/\p{Extended_Pictographic}/gu, "")
    .replace(/\s+/g, " ")
    .trim();
  const cut = text.search(/\s[|–—-]\s|:\s/);
  if (cut >= 8) text = text.slice(0, cut);
  // A bracketed tail ("(Online)", "[Hybrid]") is detail, not the name.
  text = text.replace(/\s*[([][^)\]]*[)\]]?$/u, "").trim() || text;
  if (text.length <= 34) return text;
  // Break at the last word that fits, never mid-word.
  const head = text.slice(0, 33);
  const space = head.lastIndexOf(" ");
  return `${(space >= 16 ? head.slice(0, space) : head).trimEnd()}…`;
}

/** "Winter 26/27": the season the bill is for. */
export function season(now: Date): string {
  const month = now.getMonth();
  const year = now.getFullYear() % 100;
  const two = (value: number) => String(value).padStart(2, "0");
  if (month === 11) return `Winter ${two(year)}/${two(year + 1)}`;
  if (month <= 1) return `Winter ${two(year - 1)}/${two(year)}`;
  if (month <= 4) return `Spring ${two(year)}`;
  if (month <= 7) return `Summer ${two(year)}`;
  return `Autumn ${two(year)}`;
}

/** Each element's position and type size, keyed by its act's `data-poster-id`. */
export function measure(elements: Iterable<HTMLElement>): Map<string, Landing> {
  const out = new Map<string, Landing>();
  for (const element of elements) {
    const rect = element.getBoundingClientRect();
    const act = element.closest<HTMLElement>("[data-poster-id]");
    out.set(act?.dataset.posterId ?? "", {
      left: rect.left,
      top: rect.top,
      fontSize: Number.parseFloat(getComputedStyle(element).fontSize),
    });
  }
  return out;
}

/**
 * FLIP with a uniform scale from the type size, so a title changing tier never stretches: it
 * flies from where it was, at the size it was, into its new place. New elements fade up.
 */
export function flyFrom(
  elements: HTMLElement[],
  before: Map<string, Landing>,
  vars: { duration: number; ease: string; stagger?: number },
): void {
  elements.forEach((element, index) => {
    gsap.killTweensOf(element);
    gsap.set(element, { clearProps: "transform" });
    const from = before.get(element.dataset.posterId ?? "");
    const delay = (vars.stagger ?? 0) * index;
    if (from === undefined) {
      gsap.fromTo(
        element,
        { opacity: 0, y: 14 },
        { opacity: 1, y: 0, duration: 0.5, delay: delay + 0.2, ease: "power3.out" },
      );
      return;
    }
    const rect = element.getBoundingClientRect();
    const size = Number.parseFloat(getComputedStyle(element).fontSize);
    gsap.fromTo(
      element,
      {
        x: from.left - rect.left,
        y: from.top - rect.top,
        scale: from.fontSize / size,
        transformOrigin: "0 0",
      },
      {
        x: 0,
        y: 0,
        scale: 1,
        duration: vars.duration,
        delay,
        ease: vars.ease,
        clearProps: "transform",
      },
    );
  });
}

/** Swaps the headliner or a co-headliner with a support act, and a support act with small print. */
export function rebill(order: number[]): number[] {
  const next = [...order];
  const swap = (a: number, b: number) => {
    const held = next[a];
    const other = next[b];
    if (held === undefined || other === undefined) return;
    next[a] = other;
    next[b] = held;
  };
  const pick = (from: number, to: number) => from + Math.floor(Math.random() * (to - from));
  if (next.length > 3) swap(pick(0, 3), pick(3, Math.min(next.length, BILLED)));
  else swap(0, next.length - 1);
  if (next.length > BILLED) swap(pick(3, BILLED), pick(BILLED, next.length));
  return next;
}

/**
 * The hand-off: each card title in `list` flies from its place on the poster into the card, and
 * the rest of each card fades up after it. Cards the poster didn't bill just rise in.
 */
export function flyIntoCards(list: HTMLElement, landing: Map<number, Landing>): void {
  if (reducedMotion()) return;
  const cards = [...list.querySelectorAll<HTMLElement>("li[data-event-id]")].slice(0, 12);
  cards.forEach((card, index) => {
    // Unmasked and without its hover transition until the last tween on this card settles.
    card.classList.add("ticket-flying");
    gsap.delayedCall(1.7 + index * 0.05, () => {
      card.classList.remove("ticket-flying");
    });
    const id = Number(card.dataset.eventId);
    const title = card.querySelector<HTMLElement>("h2");
    const from = landing.get(id);
    const parts = card.querySelectorAll<HTMLElement>("[data-fly-part]");
    if (title === null || from === undefined) {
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
    const rect = title.getBoundingClientRect();
    const size = Number.parseFloat(getComputedStyle(title).fontSize);
    gsap.fromTo(
      title,
      {
        x: from.left - rect.left,
        y: from.top - rect.top,
        scale: from.fontSize / size,
        transformOrigin: "0 0",
      },
      {
        x: 0,
        y: 0,
        scale: 1,
        duration: 0.8,
        delay: index * 0.04,
        ease: "power3.inOut",
        clearProps: "transform",
      },
    );
    gsap.fromTo(
      parts,
      { opacity: 0, y: 10 },
      {
        opacity: 1,
        y: 0,
        duration: 0.45,
        delay: 0.55 + index * 0.05,
        stagger: 0.04,
        ease: "power3.out",
        clearProps: "opacity,transform",
      },
    );
  });
}
