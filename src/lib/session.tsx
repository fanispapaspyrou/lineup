import { useEffect, useState, type ReactNode } from "react";
import { auth, type Session } from "./auth.ts";
import { SessionContext, type SessionState } from "./session-context.ts";

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SessionState>({ status: "loading" });
  useEffect(() => {
    let active = true;
    const apply = (session: Session | null) => {
      if (active)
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
