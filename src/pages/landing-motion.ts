import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import type { RefObject } from "react";

gsap.registerPlugin(useGSAP, ScrollTrigger);

const all = (root: Element, selector: string) => [...root.querySelectorAll<HTMLElement>(selector)];

/**
 * The landing's motion, scoped to `scope`: the sun comes up behind the hero, its lines and the app
 * window rise with it, and each section arrives once as it scrolls in. Reduced motion leaves
 * everything in its final state. Opacity, not autoAlpha: text waiting for its reveal must stay in
 * the tab order.
 */
export function useLandingMotion(scope: RefObject<HTMLElement | null>) {
  useGSAP(
    () => {
      const root = scope.current;
      if (root === null) return;
      gsap.matchMedia().add("(prefers-reduced-motion: no-preference)", (context) => {
        gsap.from(all(root, "[data-sun]"), {
          yPercent: 45,
          opacity: 0,
          duration: 2.2,
          ease: "power2.out",
        });
        gsap.from(all(root, "[data-hero]"), {
          y: 20,
          opacity: 0,
          duration: 0.8,
          ease: "power3.out",
          stagger: 0.08,
          clearProps: "transform",
        });
        gsap.from(all(root, "[data-hero-window]"), {
          y: 56,
          opacity: 0,
          duration: 1,
          delay: 0.25,
          ease: "power3.out",
          clearProps: "transform",
        });

        const items = all(root, "[data-reveal]");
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
