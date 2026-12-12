import { ALL_SEO_PAGES, GUIDES_INDEX } from "../seo/pages.ts";
import type { UserEventStatus } from "../shared/api.ts";
import type { FeedView } from "./feed-query.ts";

const preference = "lineup.analytics";
const visitor = "lineup.analytics.visitor";
const landing = "lineup.analytics.landing";
const publicRoutes = new Set(["/", GUIDES_INDEX.path, ...ALL_SEO_PAGES.map((page) => page.path)]);
const routes = new Set([
  "/signin",
  "/signup",
  "/onboarding",
  "/app",
  "/sources",
  "/privacy",
  ...publicRoutes,
]);
type Events = {
  signup_requested: { method: "email" };
  signed_in: { method: "google" | "email" };
  signin_redirect_started: { method: "google" };
  profile_saved: { editing: boolean };
  event_status_changed: {
    status: UserEventStatus | "cleared";
    score: number;
    view: FeedView;
    undo: boolean;
  };
};
type Choice = "allow" | "decline" | "ask" | "off";
let userId: string | null = null;
let generation = 0;

function config() {
  const token = (import.meta.env.VITE_POSTHOG_KEY as string | undefined)?.trim();
  const host = (import.meta.env.VITE_POSTHOG_HOST as string | undefined)?.trim() || "/ingest/eu";
  if (
    import.meta.env.VITE_LINEUP_MODE !== "live" ||
    !token?.startsWith("phc_") ||
    (host !== "/ingest/eu" && host !== "/ingest/us")
  )
    return null;
  return { token, host };
}

export function analyticsChoice(): Choice {
  if (!config()) return "off";
  try {
    const value = localStorage.getItem(preference);
    return value === "allow" || value === "decline" ? value : "ask";
  } catch {
    return "off";
  }
}

export function chooseAnalytics(choice: "allow" | "decline"): boolean {
  try {
    if (choice === "allow" && analyticsChoice() !== "allow") forgetVisitor();
    localStorage.setItem(preference, choice);
    generation++;
    window.dispatchEvent(new Event(preference));
    if (choice === "decline") forgetVisitor();
    return true;
  } catch {
    return false;
  }
}

function forgetVisitor(keepLanding = false) {
  try {
    sessionStorage.removeItem(visitor);
    if (!keepLanding) sessionStorage.removeItem(landing);
  } catch {
    // When storage is unavailable, anonymous capture is disabled too.
  }
}

export function subscribeAnalytics(update: () => void) {
  function sync(event: Event) {
    if (event.type === "storage") {
      const key = (event as StorageEvent).key;
      if (key !== null && key !== preference) return;
      generation++;
    }
    if (analyticsChoice() !== "allow") forgetVisitor();
    update();
  }
  if (analyticsChoice() === "decline") forgetVisitor();
  window.addEventListener("storage", sync);
  window.addEventListener(preference, sync);
  return () => {
    window.removeEventListener("storage", sync);
    window.removeEventListener(preference, sync);
  };
}

export function setAnalyticsUser(id: string | null) {
  if (id === userId) return;
  if (userId !== null) generation++;
  if (analyticsChoice() === "allow") forgetVisitor(userId === null);
  userId = id;
}

function visitorId() {
  const saved = sessionStorage.getItem(visitor);
  if (saved) return saved;
  const id = crypto.randomUUID();
  sessionStorage.setItem(visitor, id);
  return id;
}

// Explicit Capture v1 payloads avoid sending automatic SDK properties, referrers or cookies.
// Delivery is best effort. Never queue actions for a later user or retry after withdrawal.
async function capture(event: keyof Events | "$pageview", properties: object) {
  const target = config();
  if (!target || analyticsChoice() !== "allow") return;
  const timestamp = new Date().toISOString();
  let firstPage: string | null = null;
  try {
    firstPage = sessionStorage.getItem(landing);
    if (!firstPage || !publicRoutes.has(firstPage)) {
      firstPage = null;
      if (
        event === "$pageview" &&
        "path" in properties &&
        typeof properties.path === "string" &&
        publicRoutes.has(properties.path) &&
        userId === null
      ) {
        firstPage = properties.path;
        sessionStorage.setItem(landing, firstPage);
      }
    }
  } catch {
    // No landing attribution if tab storage is unavailable.
  }
  await fetch(target.host, {
    method: "POST",
    credentials: "omit",
    referrerPolicy: "no-referrer",
    keepalive: true,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${target.token}`,
      "PostHog-Sdk-Info": "lineup/1.0.0",
      "PostHog-Request-Id": crypto.randomUUID(),
      "PostHog-Attempt": "1",
      "PostHog-Request-Timestamp": timestamp,
    },
    body: JSON.stringify({
      created_at: timestamp,
      batch: [
        {
          event,
          uuid: crypto.randomUUID(),
          timestamp,
          distinct_id: userId ?? visitorId(),
          options: { process_person_profile: userId !== null },
          properties: firstPage ? { ...properties, landing_path: firstPage } : properties,
        },
      ],
    }),
  });
}

/** Bind to the consent and account at the start of a write. Sign-in itself can acquire an ID. */
export function trackOnSuccess<T extends keyof Events>(event: T, properties: Events[T]) {
  const started = generation;
  const allowed = analyticsChoice() === "allow";
  const account = userId;
  return () => {
    if (!allowed || started !== generation) return;
    if (account !== userId && event !== "signed_in" && event !== "signup_requested") return;
    void capture(event, properties).catch(() => undefined);
  };
}

export function trackPageview(pathname: string) {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (!routes.has(path)) return;
  void capture("$pageview", { path, $current_url: window.location.origin + path }).catch(
    () => undefined,
  );
}
