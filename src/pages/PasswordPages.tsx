import { useState, type SyntheticEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { Button, ErrorText, FieldLabel, inputClass } from "../components/ui.tsx";
import { auth, AuthFailure, MIN_PASSWORD_LENGTH } from "../lib/auth.ts";
import { useSession } from "../lib/session-context.ts";
import { useEmailCooldown } from "../lib/use-cooldown.ts";
import { AuthShell, textLinkClass } from "./AuthPage.tsx";

function message(caught: unknown): string {
  return caught instanceof AuthFailure ? caught.message : "Something went wrong. Try again.";
}

function prefilledEmail(state: unknown): string {
  if (typeof state !== "object" || state === null || !("email" in state)) return "";
  return typeof state.email === "string" ? state.email : "";
}

/** Asks for a reset link. Answers the same whether or not the email has an account. */
export function ForgotPassword() {
  const location = useLocation();
  const [email, setEmail] = useState(() => prefilledEmail(location.state));
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [remaining, startCooldown] = useEmailCooldown();

  const send = async (event?: SyntheticEvent) => {
    event?.preventDefault();
    const address = sentTo ?? email.trim();
    if (address === "") {
      setError("Enter your email.");
      document.getElementById("email")?.focus();
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await auth.requestPasswordReset(address);
      setSentTo(address);
      startCooldown();
    } catch (caught) {
      setError(message(caught));
    } finally {
      setBusy(false);
    }
  };

  const backToSignIn = (
    <p className="text-dim">
      Remembered it?{" "}
      <Link to="/signin" className={textLinkClass}>
        Sign in
      </Link>
    </p>
  );

  if (sentTo !== null)
    return (
      <AuthShell
        title="Check your inbox"
        lede={
          <>
            If <strong className="font-semibold text-fg">{sentTo}</strong> has a Lineup account, a
            reset link is on its way. It works once, for an hour.
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <Button
            variant="ghost"
            type="button"
            onClick={() => void send()}
            disabled={busy || remaining > 0}
          >
            {busy ? "Sending…" : remaining > 0 ? `Resend in ${String(remaining)}s` : "Resend link"}
          </Button>
          {error !== null && <ErrorText>{error}</ErrorText>}
        </div>
        <p className="text-dim">
          Signed up with Google? There's no password to reset:{" "}
          <Link to="/signin" className={textLinkClass}>
            continue with Google
          </Link>
          .
        </p>
      </AuthShell>
    );

  return (
    <AuthShell title="Reset your password" lede="We'll email you a link to choose a new one.">
      <form
        method="post"
        className="flex flex-col gap-5"
        onSubmit={(event) => void send(event)}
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
        {error !== null && <ErrorText>{error}</ErrorText>}
        <Button type="submit" disabled={busy}>
          {busy ? "Sending…" : "Email me a link"}
        </Button>
      </form>
      {backToSignIn}
    </AuthShell>
  );
}

/** Where the emailed reset link lands, already signed in by it: choose the new password. */
export function ResetPassword() {
  const session = useSession();
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (session.status === "loading") return null;

  // A dead link keeps any session the device already had, so its error wins over that session.
  const linkError = auth.linkError();
  if (session.status === "signed-out" || linkError !== null)
    return (
      <AuthShell
        title="This link didn't work"
        lede={linkError ?? "Reset links work once and expire after an hour."}
      >
        <Link to="/forgot-password" className={textLinkClass}>
          Send me a new link
        </Link>
      </AuthShell>
    );

  const submit = async (event: SyntheticEvent) => {
    event.preventDefault();
    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(`Use a password of at least ${String(MIN_PASSWORD_LENGTH)} characters.`);
      document.getElementById("password")?.focus();
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await auth.updatePassword(password);
      void navigate("/app", { replace: true });
    } catch (caught) {
      setError(message(caught));
      setBusy(false);
    }
  };

  return (
    <AuthShell
      title="Choose a new password"
      lede={
        session.session.user.email === null ? (
          "You'll use it the next time you sign in."
        ) : (
          <>
            For <strong className="font-semibold text-fg">{session.session.user.email}</strong>.
            You'll use it the next time you sign in.
          </>
        )
      }
    >
      <form
        method="post"
        className="flex flex-col gap-5"
        onSubmit={(event) => void submit(event)}
        noValidate
      >
        {/* Lets password managers file the new password under the right account. */}
        <input
          type="email"
          autoComplete="username"
          value={session.session.user.email ?? ""}
          readOnly
          hidden
        />
        <div className="flex flex-col gap-2">
          <FieldLabel htmlFor="password" hint={`${String(MIN_PASSWORD_LENGTH)}+ characters`}>
            New password
          </FieldLabel>
          <input
            id="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={MIN_PASSWORD_LENGTH}
            value={password}
            onChange={(event) => {
              setPassword(event.target.value);
            }}
            className={inputClass}
          />
        </div>
        {error !== null && <ErrorText>{error}</ErrorText>}
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : "Save password"}
        </Button>
      </form>
    </AuthShell>
  );
}
