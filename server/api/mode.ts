export type Mode = "live" | "replay";

export function modeFromEnv(env: Record<string, string | undefined>): Mode {
  // Hosted previews and production must never expose the shared replay mailbox.
  const hosted =
    env.VERCEL_ENV === "preview" || env.VERCEL_ENV === "production" || env.VERCEL === "1";
  return !hosted && env.LINEUP_MODE === "replay" ? "replay" : "live";
}
