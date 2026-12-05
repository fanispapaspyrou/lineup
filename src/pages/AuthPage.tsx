import { useState, type SyntheticEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router";
import {
  Button,
  ErrorText,
  FieldLabel,
  GoogleMark,
  inputClass,
  Masthead,
} from "../components/ui.tsx";
import { auth, AuthFailure } from "../lib/auth.ts";
import { useSession } from "../lib/session-context.ts";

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

export function AuthPage({ mode }: { mode: "signup" | "signin" }) {
  const copy = COPY[mode];
  const session = useSession();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"email" | "google" | null>(null);

  if (session.status === "signed-in") return <Navigate to="/app" replace />;

  const fail = (caught: unknown) => {
    setError(caught instanceof AuthFailure ? caught.message : "Something went wrong. Try again.");
    setBusy(null);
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
    setBusy("email");
    try {
      if (mode === "signup") await auth.signUp(email.trim(), password);
      else await auth.signIn(email.trim(), password);
      void navigate("/app", { replace: true });
    } catch (caught) {
      fail(caught);
    }
  };

  const google = async () => {
    setError(null);
    setBusy("google");
    try {
      await auth.signInWithGoogle();
    } catch (caught) {
      fail(caught);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col">
      <Masthead />
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-4 pb-10 sm:px-6">
        <div className="flex flex-1 flex-col justify-center gap-8 py-10">
          <header className="flex flex-col gap-2">
            <h1 className="font-bill text-bill-2xl">{copy.title}</h1>
            <p className="text-lg text-muted">{copy.lede}</p>
          </header>

          <Button
            variant="ghost"
            type="button"
            onClick={() => void google()}
            disabled={busy !== null}
          >
            <GoogleMark />
            {busy === "google" ? "Opening Google…" : "Continue with Google"}
          </Button>

          <div className="flex items-center gap-4 text-muted" aria-hidden="true">
            <span className="h-px flex-1 bg-ink/20" />
            or with email
            <span className="h-px flex-1 bg-ink/20" />
          </div>

          <form className="flex flex-col gap-5" onSubmit={(event) => void submit(event)} noValidate>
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
              <FieldLabel htmlFor="password" hint={mode === "signup" ? "6+ characters" : undefined}>
                Password
              </FieldLabel>
              <input
                id="password"
                type="password"
                autoComplete={mode === "signup" ? "new-password" : "current-password"}
                required
                minLength={6}
                value={password}
                onChange={(event) => {
                  setPassword(event.target.value);
                }}
                className={inputClass}
              />
            </div>
            {error !== null && <ErrorText>{error}</ErrorText>}
            <Button type="submit" disabled={busy !== null}>
              {busy === "email" ? copy.busy : copy.submit}
            </Button>
          </form>

          <p className="text-muted">
            {copy.switchText}{" "}
            <Link
              to={copy.switchTo}
              className="font-semibold text-ink underline decoration-accent decoration-2"
            >
              {copy.switchLink}
            </Link>
          </p>
        </div>
        <p className="text-muted">
          By continuing you agree to our{" "}
          <Link to="/privacy" className="underline hover:text-ink">
            privacy policy
          </Link>
          .
        </p>
      </main>
    </div>
  );
}
