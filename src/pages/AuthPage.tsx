import { useEffect, useRef, useState, type ReactNode, type SyntheticEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router";
import { Button, ErrorText, FieldLabel, inputClass, Masthead } from "../components/ui.tsx";
import { GoogleSignIn } from "../components/GoogleSignIn.tsx";
import { SampleRow } from "../components/SampleLineup.tsx";
import { SiftField, SiftToggle, type SiftHandle } from "../components/SiftField.tsx";
import { trackOnSuccess } from "../lib/analytics.ts";
import { auth, AuthFailure, isNotConfirmed, MIN_PASSWORD_LENGTH } from "../lib/auth.ts";
import { sampleLineup } from "../lib/sample-lineup.ts";
import { useSession } from "../lib/session-context.ts";
import { useEmailCooldown } from "../lib/use-cooldown.ts";

/** What a lineup looks like, beside the form. */
const SAMPLES = sampleLineup(["Robotics", "AI"]).slice(0, 3);

const COPY = {
  signup: {
    title: "Create your account",
    lede: "Thirty seconds, then your lineup is ready.",
    submit: "Create account",
    busy: "Creating account…",
    switchText: "Already have an account?",
    switchLink: "Sign in",
    switchTo: "/signin",
  },
  signin: {
    title: "Welcome back",
    lede: "Your lineup kept scouting while you were away.",
    submit: "Sign in",
    busy: "Signing in…",
    switchText: "New to Lineup?",
    switchLink: "Create an account",
    switchTo: "/signup",
  },
} as const;

export const textLinkClass = "font-semibold text-fg underline decoration-fg/35 decoration-2";

/** Beside the form on wide screens: the field, sifted into three events. */
function SamplePanel() {
  const field = useRef<SiftHandle>(null);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      field.current?.fill(list.current);
    }, 700);
    return () => {
      window.clearTimeout(timer);
    };
  }, []);
  return (
    <div
      data-field
      className="on-ink sticky top-4 isolate flex h-[calc(100dvh-2rem)] items-center justify-center overflow-hidden rounded-[1.75rem]"
    >
      <div className="absolute inset-0 -z-10">
        <SiftField ref={field} />
      </div>
      <div
        ref={list}
        aria-hidden="true"
        data-quiet
        className="flex w-[min(25rem,80%)] flex-col divide-y divide-fg/12"
      >
        {SAMPLES.map((event) => (
          <div key={event.id} className="py-5">
            <SampleRow event={event} />
          </div>
        ))}
      </div>
      <SiftToggle top />
    </div>
  );
}

/** The frame every auth screen shares: masthead, a narrow centred column, title and lede. */
export function AuthShell({
  title,
  lede,
  children,
  footer,
}: {
  title: string;
  lede: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-2">
      <div className="flex flex-col">
        <Masthead />
        <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-4 pb-10 pt-4 sm:px-0">
          <div className="my-auto flex flex-col gap-7">
            <header className="flex flex-col gap-2">
              <h1 className="type-display text-display-2xl">{title}</h1>
              <p className="text-dim">{lede}</p>
            </header>
            {children}
          </div>
          {footer}
        </main>
      </div>
      <div className="p-4 max-lg:hidden">
        <SamplePanel />
      </div>
    </div>
  );
}

/** After sign-up (or an unconfirmed sign-in): the account waits for the emailed link. */
function CheckInbox({ email, onBack }: { email: string; onBack: () => void }) {
  const [remaining, startCooldown] = useEmailCooldown(true);
  const [sending, setSending] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const resend = async () => {
    setSending(true);
    setError(null);
    setNote(null);
    try {
      await auth.resendConfirmation(email);
      setNote("Sent again. It can take a minute to arrive.");
      startCooldown();
    } catch (caught) {
      setError(caught instanceof AuthFailure ? caught.message : "Something went wrong. Try again.");
    } finally {
      setSending(false);
    }
  };

  return (
    <AuthShell
      title="Check your inbox"
      lede={
        <>
          We sent a link to <strong className="font-semibold text-fg">{email}</strong>. Open it on
          any device to finish creating your account.
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Button
          variant="ghost"
          type="button"
          onClick={() => void resend()}
          disabled={sending || remaining > 0}
        >
          {sending
            ? "Sending…"
            : remaining > 0
              ? `Resend email in ${String(remaining)}s`
              : "Resend email"}
        </Button>
        <p role="status" className="min-h-6 text-dim">
          {note}
        </p>
        {error !== null && <ErrorText>{error}</ErrorText>}
      </div>
      <p className="text-dim">
        Nothing arrived? Check spam. Already have an account?{" "}
        <Link to="/signin" className={textLinkClass}>
          Sign in
        </Link>{" "}
        or{" "}
        <Link to="/forgot-password" state={{ email }} className={textLinkClass}>
          reset your password
        </Link>
        .
      </p>
      <button type="button" onClick={onBack} className={`self-start ${textLinkClass}`}>
        Use a different email
      </button>
    </AuthShell>
  );
}

export function AuthPage({ mode }: { mode: "signup" | "signin" }) {
  const copy = COPY[mode];
  const session = useSession();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"email" | "google" | null>(null);
  const [unconfirmed, setUnconfirmed] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  // An expired or reused confirmation link lands here with its error (read once loaded).
  const linkError = session.status === "signed-out" ? auth.linkError() : null;

  if (session.status === "signed-in") return <Navigate to="/app" replace />;
  if (sentTo !== null)
    return (
      <CheckInbox
        email={sentTo}
        onBack={() => {
          setSentTo(null);
          setPassword("");
        }}
      />
    );

  const fail = (caught: unknown) => {
    setError(caught instanceof AuthFailure ? caught.message : "Something went wrong. Try again.");
    setUnconfirmed(caught instanceof AuthFailure && isNotConfirmed(caught.code));
    setBusy(null);
  };

  const resendFromSignIn = async () => {
    setBusy("email");
    try {
      await auth.resendConfirmation(email.trim());
      setUnconfirmed(false);
      setError(null);
      setBusy(null);
      setSentTo(email.trim());
    } catch (caught) {
      fail(caught);
    }
  };

  const submit = async (event: SyntheticEvent) => {
    event.preventDefault();
    const missing = email.trim() === "" ? "email" : password === "" ? "password" : null;
    if (missing !== null) {
      setError(missing === "email" ? "Enter your email." : "Enter your password.");
      document.getElementById(missing)?.focus();
      return;
    }
    setError(null);
    setUnconfirmed(false);
    setBusy("email");
    try {
      if (mode === "signup") {
        const success = trackOnSuccess("signup_requested", { method: "email" });
        const result = await auth.signUp(email.trim(), password);
        success();
        if (result === "check-email") {
          setBusy(null);
          setSentTo(email.trim());
          return;
        }
      } else {
        const success = trackOnSuccess("signed_in", { method: "email" });
        await auth.signIn(email.trim(), password);
        success();
      }
      void navigate("/app", { replace: true });
    } catch (caught) {
      fail(caught);
    }
  };

  const googleToken = async (token: string, nonce: string) => {
    setError(null);
    setBusy("google");
    try {
      const success = trackOnSuccess("signed_in", { method: "google" });
      await auth.signInWithGoogleIdToken(token, nonce);
      success();
      void navigate("/app", { replace: true });
    } catch (caught) {
      fail(caught);
    }
  };

  const google = async () => {
    setError(null);
    setBusy("google");
    try {
      const success = trackOnSuccess("signin_redirect_started", { method: "google" });
      await auth.signInWithGoogle();
      success();
    } catch (caught) {
      fail(caught);
    }
  };

  return (
    <AuthShell
      title={copy.title}
      lede={copy.lede}
      footer={
        <p className="text-dim">
          By continuing you agree to our{" "}
          <Link reloadDocument to="/privacy" className="underline hover:text-fg">
            privacy policy
          </Link>
          .
        </p>
      }
    >
      {linkError !== null && <ErrorText>{linkError}</ErrorText>}
      <GoogleSignIn
        busy={busy === "google"}
        disabled={busy !== null}
        onRedirect={() => void google()}
        onCredential={(token, nonce) => void googleToken(token, nonce)}
      />

      <div className="flex items-center gap-4 text-dim" aria-hidden="true">
        <span className="h-px flex-1 bg-fg/20" />
        or with email
        <span className="h-px flex-1 bg-fg/20" />
      </div>

      <form
        method="post"
        className="flex flex-col gap-5"
        onSubmit={(event) => void submit(event)}
        noValidate
      >
        <div className="flex flex-col gap-2">
          <FieldLabel htmlFor="email">Email</FieldLabel>
          <input
            id="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            required
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
            }}
            className={inputClass}
          />
        </div>
        <div className="flex flex-col gap-2">
          <FieldLabel
            htmlFor="password"
            hint={
              mode === "signup" ? (
                `${String(MIN_PASSWORD_LENGTH)}+ characters`
              ) : (
                <Link
                  to="/forgot-password"
                  state={{ email: email.trim() }}
                  className="underline hover:text-fg"
                >
                  Forgot password?
                </Link>
              )
            }
          >
            Password
          </FieldLabel>
          <input
            id="password"
            type="password"
            autoComplete={mode === "signup" ? "new-password" : "current-password"}
            required
            minLength={mode === "signup" ? MIN_PASSWORD_LENGTH : undefined}
            value={password}
            onChange={(event) => {
              setPassword(event.target.value);
            }}
            className={inputClass}
          />
        </div>
        {error !== null && <ErrorText>{error}</ErrorText>}
        {unconfirmed && (
          <Button
            variant="ghost"
            type="button"
            onClick={() => void resendFromSignIn()}
            disabled={busy !== null}
          >
            Resend confirmation email
          </Button>
        )}
        <Button type="submit" disabled={busy !== null}>
          {busy === "email" ? copy.busy : copy.submit}
        </Button>
      </form>

      <p className="text-dim">
        {copy.switchText}{" "}
        <Link to={copy.switchTo} className={textLinkClass}>
          {copy.switchLink}
        </Link>
      </p>
    </AuthShell>
  );
}
