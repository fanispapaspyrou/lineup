import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import type { RefObject } from "react";

gsap.registerPlugin(useGSAP, ScrollTrigger);

const all = (root: Element, selector: string) => [...root.querySelectorAll<HTMLElement>(selector)];

/**
 * The landing's motion, scoped to `scope`: the hero rises in, the score line is drawn part by part,
 * and the forty lines sort themselves, each once, as they scroll in. Reduced motion leaves
 * everything in its final state. Opacity, not autoAlpha: text waiting for its reveal must stay in
 * the tab order.
 */
export function useLandingMotion(scope: RefObject<HTMLElement | null>) {
  useGSAP(
    () => {
      const root = scope.current;
      if (root === null) return;
      gsap.matchMedia().add("(prefers-reduced-motion: no-preference)", (context) => {
        gsap.from(all(root, "[data-hero]"), {
          y: 20,
          opacity: 0,
          duration: 0.7,
          ease: "power3.out",
          stagger: 0.08,
          clearProps: "transform",
        });

        gsap.from(all(root, "[data-part]"), {
          scaleX: 0,
          duration: 0.5,
          ease: "power2.out",
          stagger: 0.3,
          clearProps: "transform",
          scrollTrigger: {
            trigger: root.querySelector("[data-part]"),
            start: "top 80%",
            once: true,
          },
        });

        for (const figure of all(root, "[data-many-lines]")) {
          const lines = [...figure.querySelectorAll<HTMLElement>("span")];
          const pitch = 9; // a line and its gap, in px
          gsap.from(lines, {
            // Starts in a shuffled order (17 shares no factor with 40 or 24), then sorts itself.
            y: (index: number) => (((index * 17) % lines.length) - index) * pitch,
            // Grey until the order is known, then the picks take their colours.
            backgroundColor: getComputedStyle(figure).getPropertyValue("--color-rule"),
            duration: 1.1,
            ease: "power3.inOut",
            stagger: 0.012,
            clearProps: "transform",
            scrollTrigger: { trigger: figure, start: "top 70%", once: true },
          });
        }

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
