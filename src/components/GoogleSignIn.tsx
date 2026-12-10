import { useEffect, useRef, useState } from "react";
import { googleClientId, loadGoogleIdentity, newNonce } from "../lib/google-identity.ts";
import { Button, GoogleMark } from "./ui.tsx";

/** Google renders its button at most 400px wide. */
const MAX_GOOGLE_WIDTH = 400;

/**
 * "Continue with Google". Google's own button when this build has a client ID and Google's script
 * loads, so the consent screen names our domain; otherwise (or until it's ready) our button with
 * the redirect flow, so sign-in never depends on Google's script.
 */
export function GoogleSignIn({
  busy,
  disabled,
  onRedirect,
  onCredential,
}: {
  busy: boolean;
  disabled: boolean;
  /** The redirect flow (fallback). */
  onRedirect: () => void;
  /** Google's button returned an ID token for this raw nonce. */
  onCredential: (token: string, nonce: string) => void;
}) {
  const clientId = googleClientId();
  const wrapper = useRef<HTMLDivElement>(null);
  const slot = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  // The latest handler, so Google's callback (registered once) never calls a stale one.
  const handler = useRef(onCredential);
  useEffect(() => {
    handler.current = onCredential;
  }, [onCredential]);

  useEffect(() => {
    if (clientId === null) return;
    const run = { cancelled: false };
    void (async () => {
      try {
        const [google, nonce] = await Promise.all([loadGoogleIdentity(), newNonce()]);
        const parent = slot.current;
        const box = wrapper.current;
        if (run.cancelled || parent === null || box === null) return;
        google.initialize({
          client_id: clientId,
          callback: (response) => {
            handler.current(response.credential, nonce.raw);
          },
          nonce: nonce.hashed,
          ux_mode: "popup",
          use_fedcm_for_button: true,
          itp_support: true,
        });
        google.renderButton(parent, {
          type: "standard",
          theme: "outline",
          size: "large",
          text: "continue_with", // same words as the fallback, so nothing changes once it loads
          shape: "rectangular",
          logo_alignment: "center",
          width: Math.min(MAX_GOOGLE_WIDTH, Math.max(200, Math.round(box.clientWidth))),
          locale: "en",
        });
        setReady(true);
      } catch {
        // Script blocked or offline: the redirect button below stays.
      }
    })();
    return () => {
      run.cancelled = true;
    };
  }, [clientId]);

  // Google's button can't be disabled, so while any sign-in is in flight ours stands in, disabled.
  const useGoogleButton = clientId !== null && ready && !disabled;
  return (
    <div ref={wrapper} className="flex min-h-12 flex-col items-center justify-center">
      {clientId !== null && (
        <div
          ref={slot}
          className={useGoogleButton ? "flex w-full justify-center" : "hidden w-full"}
          aria-hidden={!useGoogleButton}
        />
      )}
      {!useGoogleButton && (
        <Button
          variant="ghost"
          type="button"
          className="w-full"
          onClick={onRedirect}
          disabled={disabled}
        >
          <GoogleMark />
          {busy ? "Signing in with Google…" : "Continue with Google"}
        </Button>
      )}
    </div>
  );
}
