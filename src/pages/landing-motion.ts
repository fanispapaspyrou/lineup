import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import type { RefObject } from "react";

gsap.registerPlugin(useGSAP, ScrollTrigger);

const all = (root: Element, selector: string) => [...root.querySelectorAll<HTMLElement>(selector)];

/**
 * The landing's motion, scoped to `scope`: each section arrives once as it scrolls in. The hero's
 * entrance is CSS (`[data-hero]` in index.css): the page is prerendered, so by the time this runs
 * the hero has been read, and hiding it again would make it blink. Reduced motion leaves everything
 * in its final state. Opacity, not autoAlpha: text waiting for its reveal must stay in the tab order.
 */
export function useLandingMotion(scope: RefObject<HTMLElement | null>) {
  useGSAP(
    () => {
      const root = scope.current;
      if (root === null) return;
      gsap.matchMedia().add("(prefers-reduced-motion: no-preference)", (context) => {
        // What is already on screen stays as it is, for the same reason.
        const items = all(root, "[data-reveal]").filter(
          (item) => item.getBoundingClientRect().top >= window.innerHeight,
        );
        if (items.length === 0) return;
        gsap.set(items, { y: 24, opacity: 0 });
        ScrollTrigger.batch(items, {
          start: "top 90%",
          once: true,
          onEnter: (batch) => {
            context.add(() => {
              gsap.to(batch, {
                y: 0,
                opacity: 1,
                duration: 0.7,
                ease: "power3.out",
                stagger: 0.08,
                clearProps: "transform",
              });
            });
          },
        });
      });
    },
    { scope },
  );
}
