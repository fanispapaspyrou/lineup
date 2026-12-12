/// <reference types="vite-plugin-pwa/client" />
import { registerSW } from "virtual:pwa-register";

/**
 * Keeps the installed app current. The service worker answers every visit from its cache, so a
 * new deploy otherwise shows only after a second reload (or, in an installed app resumed from the
 * background, much later). Here the app checks for a new version on open, whenever it comes back
 * to the foreground, and hourly. A new version is applied at once if the page was opened moments
 * ago (nothing to lose yet); otherwise it waits until the page is hidden, so nobody is reloaded
 * mid-form.
 */
const FRESH_MS = 10_000;
const HOURLY_MS = 60 * 60 * 1000;

let pending = false;

const updateSW = registerSW({
  immediate: true,
  onNeedRefresh() {
    pending = true;
    if (document.visibilityState === "hidden" || performance.now() < FRESH_MS) {
      void updateSW(true);
    }
  },
  onRegisteredSW(_url, registration) {
    if (registration === undefined) return;
    const check = () => {
      void registration.update();
    };
    window.setInterval(check, HOURLY_MS);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") check();
    });
  },
});

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden" && pending) void updateSW(true);
});
