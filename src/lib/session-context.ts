import { createContext, useContext } from "react";
import type { Session } from "./auth.ts";

export type SessionState =
  { status: "loading" } | { status: "signed-out" } | { status: "signed-in"; session: Session };

export const SessionContext = createContext<SessionState>({ status: "loading" });

export function useSession(): SessionState {
  return useContext(SessionContext);
}
