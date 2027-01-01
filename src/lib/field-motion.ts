import { useSyncExternalStore } from "react";

/* Whether the visitor paused the moving particles. One choice for every field, kept for the tab, so
   it survives the full page loads between the landing and sign-up. */

const KEY = "lineup:field-paused";
const listeners = new Set<() => void>();
let paused: boolean | null = null;

function isPaused(): boolean {
  if (paused === null) {
    try {
      paused = window.sessionStorage.getItem(KEY) === "1";
    } catch {
      paused = false; // Storage is blocked: the choice lasts until the page is left.
    }
  }
  return paused;
}

export function setFieldPaused(next: boolean): void {
  paused = next;
  try {
    window.sessionStorage.setItem(KEY, next ? "1" : "0");
  } catch {
    // Storage is blocked: see above.
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const useFieldPaused = (): boolean => useSyncExternalStore(subscribe, isPaused, () => false);
