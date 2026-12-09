import { useEffect, useState } from "react";

/** Supabase Auth sends at most one email a minute per address (config.jsonc max_frequency). */
const EMAIL_COOLDOWN_MS = 60_000;

/**
 * Seconds left before another auth email may be asked for, and a function that restarts the wait.
 * `startCooling` begins the wait at once, for a screen shown right after an email went out.
 */
export function useEmailCooldown(startCooling = false): [number, () => void] {
  const [until, setUntil] = useState(() => (startCooling ? Date.now() + EMAIL_COOLDOWN_MS : 0));
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (until <= now) return;
    const timer = window.setTimeout(() => {
      setNow(Date.now());
    }, 1000);
    return () => {
      window.clearTimeout(timer);
    };
  }, [until, now]);
  const restart = () => {
    const at = Date.now();
    setNow(at);
    setUntil(at + EMAIL_COOLDOWN_MS);
  };
  return [Math.max(0, Math.ceil((until - now) / 1000)), restart];
}
