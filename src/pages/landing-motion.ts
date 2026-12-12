import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import type { RefObject } from "react";

gsap.registerPlugin(useGSAP, ScrollTrigger, SplitText);

// Calm tempo (PRODUCT.md "Landing motion"): short rises, soft strong ease-out, short staggers.
// Opacity, not autoAlpha: text waiting for its reveal must stay in the tab order.
const RISE = { y: 14, opacity: 0, duration: 0.7, ease: "power3.out" } as const;
const LINES = { yPercent: 105, duration: 0.95, stagger: 0.09, ease: "power4.out" } as const;
const RULE = { scaleX: 0, duration: 0.9, ease: "expo.out" } as const;

const all = <T extends Element>(root: Element, selector: string) => [
  ...root.querySelectorAll<T>(selector),
];

/**
 * Lines rise out of a mask. Split once fonts are in (line breaks depend on them), then revert to
 * plain text when done, so later resizes reflow normally.
 */
function maskedLines(target: Element, context: gsap.Context) {
  gsap.set(target, { autoAlpha: 0 });
  void document.fonts.ready.then(() => {
    // The page may have unmounted (or StrictMode remounted it) while fonts loaded.
    if (context.isReverted || !target.isConnected) return;
    context.add(() => {
      const split = SplitText.create(target, {
        type: "lines",
        mask: "lines",
        linesClass: "split-line",
      });
      // Then a flex column (after measuring lines, or every word becomes a line): the masks'
      // negative margins (room for descenders) must not collapse between lines, or the split
      // lines sit lower and snap up on revert.
      gsap.set(target, { display: "flex", flexDirection: "column", autoAlpha: 1 });
      gsap.from(split.lines, {
        ...LINES,
        onComplete: () => {
          split.revert();
          gsap.set(target, { clearProps: "display,flexDirection" });
        },
      });
    });
  });
}

/**
 * The landing's motion, scoped to `scope`. Elements opt in with data attributes:
 * hero-title / hero-rise / hero-chrome for the entrance, section-title and reveal-item (with a
 * data-rule and data-reveal-body inside) for scroll reveals, rail / rail-fill / step-num for the
 * scroll-drawn steps rail. Reduced motion leaves everything in its final state.
 */
export function useLandingMotion(scope: RefObject<HTMLElement | null>, onBillReady: () => void) {
  useGSAP(
    () => {
      const root = scope.current;
      if (root === null) return;
      const mm = gsap.matchMedia();

      mm.add("(prefers-reduced-motion: reduce)", () => {
        onBillReady();
      });

      mm.add("(prefers-reduced-motion: no-preference)", (context) => {
        // Hero: headline, then copy and actions, then the bill arrives and starts scoring.
        const title = root.querySelector("[data-hero-title]");
        if (title !== null) maskedLines(title, context);
        const hero = gsap.timeline();
        hero.from(
          all(root, "[data-hero-chrome]"),
          { autoAlpha: 0, duration: 0.5, ease: "power2.out" },
          0,
        );
        hero.from(all(root, "[data-hero-rise]"), { ...RISE, stagger: 0.08 }, 0.35);
        // The route diagram starts where it sits (no rise): it animates its own stations.
        hero.call(onBillReady, [], 0.8);

        // Section titles rise out of their mask when they scroll in. Work started later joins
        // the context, so unmount still reverts it.
        for (const heading of all(root, "[data-section-title]")) {
          gsap.set(heading, { autoAlpha: 0 });
          ScrollTrigger.create({
            trigger: heading,
            start: "top 85%",
            once: true,
            onEnter: () => {
              maskedLines(heading, context);
            },
          });
        }

        // Each item rules its line first, then its text rises under it.
        const items = all<HTMLElement>(root, "[data-reveal-item]");
        for (const item of items) {
          // Not every item draws a rule (the how-it-works stations don't).
          const rules = all(item, "[data-rule]");
          if (rules.length > 0) gsap.set(rules, { scaleX: 0 });
          gsap.set(all(item, "[data-reveal-body]"), { y: RISE.y, opacity: 0 });
        }
        ScrollTrigger.batch(items, {
          start: "top 88%",
          once: true,
          onEnter: (batch) => {
            context.add(() => {
              batch.forEach((item, index) => {
                const tl = gsap.timeline({ delay: index * 0.1 });
                const rules = all(item, "[data-rule]");
                if (rules.length > 0) tl.to(rules, { ...RULE, scaleX: 1 });
                tl.to(all(item, "[data-reveal-body]"), { ...RISE, y: 0, opacity: 1 }, 0.15);
              });
            });
          },
        });

        // The route re-sorts after it scores (and on every re-pick), pushing everything below down:
        // re-measure trigger positions when the page height changes.
        let lastHeight = root.offsetHeight;
        let pending = 0;
        const heightWatch = new ResizeObserver(() => {
          if (root.offsetHeight === lastHeight) return;
          lastHeight = root.offsetHeight;
          window.clearTimeout(pending);
          pending = window.setTimeout(() => {
            ScrollTrigger.refresh();
          }, 150);
        });
        heightWatch.observe(root);

        // The sample ticket prints. The paper glides out of the slot (one smooth feed, no steps),
        // each printed line appears the moment it clears the slot, a soft light swells over the
        // printer while it works and dims to a low glow after, then the ticket tears off: a small tug down and a twist that settles
        // with a soft spring, lifting off the page with its shadow.
        const printed = root.querySelector<HTMLElement>("[data-print]");
        const paper = root.querySelector<HTMLElement>("[data-print-paper]");
        const glow = root.querySelector("[data-printer-glow]");
        const slot = root.querySelector("[data-printer-slot]");
        if (printed !== null && paper !== null) {
          const rows = all(paper, ".ticket > *");
          // Clip only above the slot; the sides and the bottom stay open for the twist and shadow.
          gsap.set(printed, { clipPath: "inset(0px -64px -120px -64px)" });
          gsap.set(paper, { yPercent: -100, transformOrigin: "50% 0%" });
          gsap.set(rows, { autoAlpha: 0, y: 8 });
          // Dark until it prints (the CSS resting state is the after-print glow).
          if (glow !== null) gsap.set(glow, { opacity: 0, scaleY: 0.6 });
          if (slot !== null) gsap.set(slot, { opacity: 0 });
          ScrollTrigger.create({
            trigger: printed,
            start: "top 75%",
            once: true,
            onEnter: () => {
              context.add(() => {
                const shown = new Set<Element>();
                const height = paper.offsetHeight;
                const reveal = () => {
                  // How much paper is out of the slot, in px from the ticket's top.
                  const out = height * (1 + Number(gsap.getProperty(paper, "yPercent")) / 100);
                  for (const row of rows) {
                    if (shown.has(row) || !(row instanceof HTMLElement)) continue;
                    if (row.offsetTop + Math.min(row.offsetHeight, 24) > out) continue;
                    shown.add(row);
                    gsap.to(row, { autoAlpha: 1, y: 0, duration: 0.45, ease: "power2.out" });
                  }
                };
                const print = gsap.timeline();
                // The light swells out across the printer over the feed's ease-in: no blinking.
                if (glow !== null) {
                  print.to(glow, { opacity: 1, scaleY: 1, duration: 1.1, ease: "sine.out" }, 0);
                }
                if (slot !== null)
                  print.to(slot, { opacity: 1, duration: 0.8, ease: "sine.out" }, 0);
                print
                  .to(
                    paper,
                    { yPercent: 0, duration: 2.2, ease: "power2.inOut", onUpdate: reveal },
                    0.2,
                  )
                  .call(() => {
                    // Anything the last frame missed.
                    gsap.to(rows, { autoAlpha: 1, y: 0, duration: 0.3, ease: "power2.out" });
                  })
                  // Tear off: a short tug and twist…
                  .to(
                    paper,
                    { y: 12, rotation: -2.4, duration: 0.22, ease: "power2.out" },
                    "+=0.15",
                  )
                  .to(
                    paper,
                    {
                      filter: "drop-shadow(0 22px 26px rgb(0 0 0 / 0.45))",
                      duration: 0.5,
                      ease: "power2.out",
                    },
                    "<",
                  )
                  // …then it settles, a little askew, like a ticket set down on the table.
                  .to(paper, { y: 6, rotation: -1.2, duration: 1.4, ease: "elastic.out(1, 0.4)" });
                // After the tear-off it dims slowly to a low glow that stays on.
                if (glow !== null) {
                  print.to(glow, { opacity: 0.55, duration: 2.2, ease: "sine.inOut" }, "<");
                }
                if (slot !== null)
                  print.to(slot, { opacity: 0.4, duration: 2.2, ease: "sine.inOut" }, "<");
              });
            },
          });
        }

        return () => {
          heightWatch.disconnect();
          window.clearTimeout(pending);
        };
      });

      // Steps rail: the amber line follows the scroll (down on phones, across from 48rem), and
      // each station fills as the line reaches it. Both only go forward: scrolling back up keeps
      // the line drawn and the stations filled. Its own matchMedia entry, so crossing the
      // breakpoint (a phone turned to landscape) rebuilds it on the right axis.
      mm.add(
        { motion: "(prefers-reduced-motion: no-preference)", across: "(min-width: 48rem)" },
        (context) => {
          if (context.conditions?.motion !== true) return;
          const across = context.conditions.across === true;
          const rail = root.querySelector("[data-rail]");
          const fill = root.querySelector("[data-rail-fill]");
          if (rail === null || fill === null) return;
          const axis = across ? "scaleX" : "scaleY";
          gsap.set(fill, { [axis]: 0 });
          const numerals = all<HTMLElement>(root, "[data-step-num]");
          for (const numeral of numerals) numeral.classList.add("station-pending");
          // Each station fills when the drawn line reaches its place along the rail, so on
          // laptops, where all three sit at the same height, they light up in turn with the line.
          // Re-measured on every refresh (resize, fonts re-wrapping the text, page height changes).
          let stops: { numeral: HTMLElement; along: number }[] = [];
          const measure = () => {
            const railBox = rail.getBoundingClientRect();
            stops = numerals.map((numeral) => {
              const box = numeral.getBoundingClientRect();
              const along = across
                ? (box.left + box.width / 2 - railBox.left) / railBox.width
                : (box.top + box.height / 2 - railBox.top) / railBox.height;
              return { numeral, along: Math.min(1, Math.max(0, along)) };
            });
          };
          measure();
          const lightUp = () => {
            const drawn = Number(gsap.getProperty(fill, axis));
            for (const stop of stops) {
              if (drawn > 0 && drawn >= stop.along - 0.02)
                stop.numeral.classList.remove("station-pending");
            }
          };
          // One reusable tween that chases the scroll (quickTo), instead of a new tween per
          // scroll frame: no per-frame allocation, and the line keeps an even glide.
          const draw = gsap.quickTo(fill, axis, {
            duration: 0.5,
            ease: "power2.out",
            onUpdate: lightUp,
          });
          let reached = 0;
          ScrollTrigger.create({
            trigger: rail,
            start: "top 70%",
            end: across ? "bottom 45%" : "bottom 65%",
            onRefresh: () => {
              measure();
              lightUp();
            },
            onUpdate: (self) => {
              if (self.progress <= reached) return;
              reached = self.progress;
              draw(reached);
            },
          });
          return () => {
            for (const numeral of numerals) numeral.classList.remove("station-pending");
          };
        },
      );
    },
    { scope },
  );
}
