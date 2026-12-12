import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useLocation } from "react-router";
import {
  analyticsChoice,
  chooseAnalytics,
  subscribeAnalytics,
  trackPageview,
} from "../lib/analytics.ts";
import { useSession } from "../lib/session-context.ts";
import { Button } from "./ui.tsx";

function useChoice() {
  return useSyncExternalStore(subscribeAnalytics, analyticsChoice, () => "off" as const);
}

export function AnalyticsSettings() {
  const choice = useChoice();
  const [failed, setFailed] = useState(false);
  if (choice === "off") return null;
  return (
    <div>
      <div className="flex flex-wrap gap-3">
        {(["allow", "decline"] as const).map((value) => (
          <Button
            key={value}
            type="button"
            variant={choice === value ? "primary" : "ghost"}
            aria-pressed={choice === value}
            onClick={() => {
              setFailed(!chooseAnalytics(value));
            }}
          >
            {value === "allow" ? "Allow analytics" : "Decline"}
          </Button>
        ))}
      </div>
      {failed && <p role="alert">Your browser couldn’t save this choice.</p>}
    </div>
  );
}

export function Analytics() {
  const choice = useChoice();
  const { pathname } = useLocation();
  const { status } = useSession();
  const last = useRef<string | null>(null);
  useEffect(() => {
    if (choice !== "allow") {
      last.current = null;
    } else if (status !== "loading" && last.current !== pathname) {
      last.current = pathname;
      trackPageview(pathname);
    }
  }, [choice, status, pathname]);

  if (
    choice !== "ask" ||
    ["/privacy", "/reset-password", "/forgot-password"].includes(pathname.replace(/\/+$/, ""))
  )
    return null;
  return (
    // Floats over the bottom of the page: it only appears after hydration, so in the page flow
    // it pushed everything down a beat after the first paint (a visible jump and layout shift).
    <aside
      aria-label="Optional analytics"
      className="fixed inset-x-0 bottom-0 z-40 animate-toast border-t border-rule bg-surface pb-[env(safe-area-inset-bottom)] shadow-toast"
    >
      <div className="mx-auto flex max-w-page flex-col gap-3 px-4 py-4 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-8">
        <p className="max-w-[65ch]">
          May we use PostHog to see which pages and features you use? We include your account ID
          when signed in. You can change this in{" "}
          <a className="underline" href="/privacy">
            Privacy
          </a>
          .
        </p>
        <AnalyticsSettings />
      </div>
    </aside>
  );
}
