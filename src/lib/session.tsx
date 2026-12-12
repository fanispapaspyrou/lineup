import { useEffect, useState, type ReactNode } from "react";
import { setAnalyticsUser } from "./analytics.ts";
import { auth, type Session } from "./auth.ts";
import { SessionContext, type SessionState } from "./session-context.ts";

/** The service worker's network-first cache of /api/feed and /api/me (vite.config.ts). */
const API_CACHE = "lineup-api";

/** Whose responses the API cache holds; another account signing in drops it. */
const CACHE_OWNER_KEY = "lineup.api-cache-owner";

/** A signed-out device keeps no one's feed: the next person can't read it offline. */
function dropApiCache(): void {
  if (typeof caches === "undefined") return;
  caches.delete(API_CACHE).catch(() => undefined);
}

/**
 * The cache is keyed by URL only. A request still in flight at sign-out can write it back after
 * the delete, so a different account signing in drops it again before it reads anything.
 */
function claimApiCache(userId: string): void {
  try {
    if (localStorage.getItem(CACHE_OWNER_KEY) !== userId) {
      dropApiCache();
      localStorage.setItem(CACHE_OWNER_KEY, userId);
    }
  } catch {
    dropApiCache();
  }
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SessionState>({ status: "loading" });
  useEffect(() => {
    let active = true;
    const apply = (session: Session | null) => {
      if (!active) return;
      setAnalyticsUser(session?.user.id ?? null);
      if (session === null) dropApiCache();
      else claimApiCache(session.user.id);
      setState(session === null ? { status: "signed-out" } : { status: "signed-in", session });
    };
    const unsubscribe = auth.subscribe(apply);
    void auth.current().then(apply);
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);
  return <SessionContext value={state}>{children}</SessionContext>;
}
