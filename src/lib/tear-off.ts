import { reducedMotion } from "./poster.ts";

const CARRIED = ["--notch", "--color-ground"];

/**
 * Rips a ticket's stub off along its perforation. It animates a copy, so the dismissal itself is
 * reported at once and the real ticket can leave the list without waiting for it.
 */
export function tearOff(stub: HTMLElement | null): void {
  if (stub === null || reducedMotion()) return;
  const box = stub.getBoundingClientRect();
  const style = getComputedStyle(stub);
  const copy = stub.cloneNode(true);
  if (!(copy instanceof HTMLElement)) return;
  copy.setAttribute("aria-hidden", "true");
  for (const node of copy.querySelectorAll<HTMLElement>("*")) {
    node.removeAttribute("data-testid");
    // A copied score or stamp would play its arrival again.
    node.style.animation = "none";
  }
  // The copy leaves its ticket, so it takes along what it inherited there.
  for (const name of CARRIED) copy.style.setProperty(name, style.getPropertyValue(name));
  Object.assign(copy.style, {
    position: "fixed",
    zIndex: "25",
    left: `${String(box.left)}px`,
    top: `${String(box.top)}px`,
    width: `${String(box.width)}px`,
    height: `${String(box.height)}px`,
  });
  document.body.append(copy);
  copy.animate(
    [
      { transform: "none" },
      { transform: "rotate(9deg) translateX(3px)", offset: 0.3 },
      { transform: "rotate(26deg) translate(40px, 120px)", opacity: 0 },
    ],
    { duration: 420, easing: "cubic-bezier(0.5, 0, 0.9, 0.5)" },
  ).onfinish = () => {
    copy.remove();
  };
}
