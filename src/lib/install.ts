/**
 * "Install app" (SPEC "Installable PWA"). Chrome and Edge fire `beforeinstallprompt` once, often
 * before React mounts, so the event is caught here at import (main.tsx imports this first) and
 * kept until the button asks for it. iOS has no prompt: the button shows Share → Add to Home
 * Screen instead. Everywhere else (Firefox, an installed app) there is nothing to offer.
 */

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

/** native: the browser's own install prompt. ios: show the Add to Home Screen steps. */
export type InstallMode = "native" | "ios" | null;

let deferred: InstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) listener();
}

function isStandalone(): boolean {
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return iosStandalone || window.matchMedia("(display-mode: standalone)").matches;
}

function isIos(): boolean {
  const ua = navigator.userAgent;
  // iPadOS reports itself as a Mac; touch points give it away.
  const apple =
    /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  // In-app browsers (Instagram, LinkedIn, Gmail) have no "Safari/" token and can't add to the
  // Home Screen at all, so they get no button.
  return apple && /Safari\//.test(ua);
}

/** Where Share is: Safari's toolbar, or the address bar in Chrome, Edge and Firefox on iOS. */
export function iosShareLocation(): "toolbar" | "address bar" {
  return /CriOS|EdgiOS|FxiOS/.test(navigator.userAgent) ? "address bar" : "toolbar";
}

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => {
    // Keep Chrome's mini-infobar away: the app offers the button itself.
    event.preventDefault();
    deferred = event as InstallPromptEvent;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    installed = true;
    deferred = null;
    notify();
  });
}

export function installMode(): InstallMode {
  if (installed || isStandalone()) return null;
  if (deferred !== null) return "native";
  return isIos() ? "ios" : null;
}

export function subscribeInstall(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Opens the browser's install prompt. The event works once, whatever the user answers. */
export async function promptInstall(): Promise<void> {
  const event = deferred;
  if (event === null) return;
  deferred = null;
  try {
    await event.prompt();
    const { outcome } = await event.userChoice;
    if (outcome === "accepted") installed = true;
  } finally {
    // Even if Chrome refuses (a used event): the button must not stay as a dead control.
    notify();
  }
}
