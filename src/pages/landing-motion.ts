import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import type { RefObject } from "react";

gsap.registerPlugin(useGSAP, ScrollTrigger, SplitText);

// Opacity, not autoAlpha: text waiting for its reveal must stay in the tab order.
const RISE = { y: 28, opacity: 0, duration: 0.7, ease: "power3.out" } as const;

const all = (root: Element, selector: string) => [...root.querySelectorAll<HTMLElement>(selector)];

/**
 * Lines rise out of a mask. Split once fonts are in (line breaks depend on them), then revert to
 * plain text when done, so later resizes reflow normally.
 */
function maskedLines(target: Element, context: gsap.Context) {
  gsap.set(target, { opacity: 0 });
  void document.fonts.ready.then(() => {
    // The page may have unmounted (or StrictMode remounted it) while fonts loaded.
    if (context.isReverted || !target.isConnected) return;
    context.add(() => {
      const split = SplitText.create(target, {
        type: "lines",
        mask: "lines",
        linesClass: "split-line",
      });
      // A flex column after measuring lines: the masks' negative margins must not collapse between
      // lines, or the title sits lower and snaps up on revert.
      gsap.set(target, { display: "flex", flexDirection: "column", opacity: 1 });
      gsap.from(split.lines, {
        yPercent: 105,
        duration: 0.85,
        stagger: 0.09,
        ease: "power4.out",
        onComplete: () => {
          split.revert();
          gsap.set(target, { clearProps: "display,flexDirection" });
        },
      });
    });
  });
}

/**
 * The landing's motion, scoped to `scope`. Elements opt in with data attributes: hero-title,
 * hero-rise and ticket for the entrance; section-title, reveal, slide, punch and footer-mark as
 * they scroll in. Reduced motion leaves everything in its final state.
 */
export function useLandingMotion(scope: RefObject<HTMLElement | null>) {
  useGSAP(
    () => {
      const root = scope.current;
      if (root === null) return;
      gsap.matchMedia().add("(prefers-reduced-motion: no-preference)", (context) => {
        for (const title of all(root, "[data-hero-title]")) maskedLines(title, context);
        gsap.from(all(root, "[data-hero-rise]"), { ...RISE, stagger: 0.08, delay: 0.25 });
        // The tickets are dealt onto the poster, then square up.
        gsap.from(all(root, "[data-hero-tickets] [data-ticket]"), {
          y: 160,
          rotation: (index) => (index % 2 === 0 ? 5 : -5),
          opacity: 0,
          duration: 0.75,
          delay: 0.3,
          stagger: 0.08,
          ease: "power3.out",
          clearProps: "transform,opacity",
        });

        for (const title of all(root, "[data-section-title]")) {
          gsap.set(title, { opacity: 0 });
          ScrollTrigger.create({
            trigger: title,
            start: "top 88%",
            once: true,
            onEnter: () => {
              maskedLines(title, context);
            },
          });
        }

        /** Each batch that scrolls in together arrives one after another. */
        const arrive = (selector: string, from: gsap.TweenVars, to: gsap.TweenVars) => {
          const items = all(root, selector);
          if (items.length === 0) return;
          gsap.set(items, from);
          ScrollTrigger.batch(items, {
            start: "top 92%",
            once: true,
            onEnter: (batch) => {
              context.add(() => {
                gsap.to(batch, { duration: 0.7, ease: "power3.out", stagger: 0.07, ...to });
              });
            },
          });
        };
        arrive("[data-reveal]", { y: RISE.y, opacity: 0 }, { y: 0, opacity: 1 });
        arrive("[data-slide]", { xPercent: -12, opacity: 0 }, { xPercent: 0, opacity: 1 });
        arrive(".ticket-hand", { y: 120, opacity: 0 }, { y: 0, opacity: 1 });
        arrive("[data-punch]", { scaleX: 0 }, { scaleX: 1, duration: 0.45, stagger: 0.08 });

        // The closing wordmark rises with the scroll.
        const mark = root.querySelector("[data-footer-mark]");
        if (mark !== null)
          gsap.from(mark, {
            yPercent: 45,
            ease: "none",
            scrollTrigger: { trigger: mark, start: "top bottom", end: "max", scrub: 0.4 },
          });
      });
    },
    { scope },
  );
}
