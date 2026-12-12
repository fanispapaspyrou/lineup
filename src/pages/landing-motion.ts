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
 * hero-title / hero-rise / hero-route for the entrance, section-title and reveal-item (with a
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
        // The route stays visible from the first frame (it animates its own stations); it only settles up.
        hero.from(
          all(root, "[data-hero-route]"),
          { y: 28, duration: 0.9, ease: "power3.out" },
          0.3,
        );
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

        // The sample ticket prints: it feeds out of the slot top first, in line-sized steps.
        const printed = root.querySelector("[data-print]");
        if (printed !== null) {
          gsap.set(printed, { clipPath: "inset(0 0 100% 0)", y: -48 });
          ScrollTrigger.create({
            trigger: printed,
            start: "top 80%",
            once: true,
            onEnter: () => {
              context.add(() => {
                gsap.to(printed, {
                  clipPath: "inset(0 0 0% 0)",
                  y: 0,
                  duration: 1.6,
                  ease: "steps(22)",
                  clearProps: "clipPath,transform",
                });
              });
            },
          });
        }

        // Steps rail: the amber line follows the scroll (down on phones, across from lg), and each
        // station fills as the line reaches it. Both only go forward: scrolling back up keeps the
        // line drawn and the stations filled.
        const rail = root.querySelector("[data-rail]");
        const fill = root.querySelector("[data-rail-fill]");
        if (rail !== null && fill !== null) {
          const across = window.matchMedia("(min-width: 48rem)").matches;
          const axis = across ? "scaleX" : "scaleY";
          gsap.set(fill, { [axis]: 0 });
          let reached = 0;
          ScrollTrigger.create({
            trigger: rail,
            start: "top 65%",
            end: "bottom 65%",
            onUpdate: (self) => {
              if (self.progress <= reached) return;
              reached = self.progress;
              // Join the context so a revert (unmount, reduced motion turned on) kills it.
              context.add(() => {
                gsap.to(fill, {
                  [axis]: reached,
                  duration: 0.6,
                  ease: "power3.out",
                  overwrite: true,
                });
              });
            },
          });
          for (const numeral of all(root, "[data-step-num]")) {
            numeral.classList.add("station-pending");
            ScrollTrigger.create({
              trigger: numeral,
              start: "center 65%",
              once: true,
              onEnter: () => {
                numeral.classList.remove("station-pending");
              },
            });
          }
        }
        return () => {
          heightWatch.disconnect();
          window.clearTimeout(pending);
          for (const numeral of all(root, "[data-step-num]")) {
            numeral.classList.remove("station-pending");
          }
        };
      });
    },
    { scope },
  );
}
