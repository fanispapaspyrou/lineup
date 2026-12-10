import { createClient } from "@supabase/supabase-js";

/**
 * Browser auth (SPEC: supabase-js is used for auth only; data goes through /api). Replay mode
 * (E2E, offline dev) swaps in /api/__test/auth so sign-up never leaves the machine.
 */
export interface SessionUser {
  id: string;
  email: string | null;
  name: string | null;
}

export interface Session {
  accessToken: string;
  user: SessionUser;
}

/** What sign-up led to: a session now, or a confirmation email to open first. */
export type SignUpResult = "signed-in" | "check-email";

export interface AuthClient {
  current(): Promise<Session | null>;
  /** Called with the new session (or null) whenever it changes. Returns an unsubscribe. */
  subscribe(listener: (session: Session | null) => void): () => void;
  signUp(email: string, password: string): Promise<SignUpResult>;
  signIn(email: string, password: string): Promise<void>;
  signInWithGoogle(): Promise<void>;
  /** Signs in with an ID token from Google's button on our page (and the raw nonce behind it). */
  signInWithGoogleIdToken(token: string, nonce: string): Promise<void>;
  /** Sends the sign-up confirmation email again (Supabase allows one a minute). */
  resendConfirmation(email: string): Promise<void>;
  /** Emails a reset link when the address has an account; succeeds the same way when it doesn't. */
  requestPasswordReset(email: string): Promise<void>;
  /** Sets a new password for the signed-in user (after opening a reset link). */
  updatePassword(password: string): Promise<void>;
  /** Why the email link this page was opened from didn't work, in words; null when it did. */
  linkError(): string | null;
  /** A fresh token after a 401, or null when the session is gone. */
  refresh(): Promise<Session | null>;
  signOut(): Promise<void>;
}

/** Supabase's minimum (supabase/config.jsonc minimum_password_length); replay enforces it too. */
export const MIN_PASSWORD_LENGTH = 8;

export class AuthFailure extends Error {
  override name = "AuthFailure";
  /** The provider's error code, so a page can offer the right next step. */
  readonly code: string;

  constructor(code: string) {
    super(friendly(code));
    this.code = code;
  }
}

/** True for an email-not-confirmed error, by code or (when Supabase sends none) by message. */
export function isNotConfirmed(code: string): boolean {
  return /not_confirmed|not confirmed/i.test(code);
}

/**
 * Supabase sends a confirmation or reset email to one address at most once a minute, and says so
 * only when the address has an account. Showing that error would reveal who is registered, so it
 * reads as "sent" (an email from under a minute ago is on its way anyway).
 */
function isEmailRateLimit(code: string): boolean {
  return /over_email_send_rate_limit|security purposes/i.test(code);
}

/** Supabase and replay error codes, in words a person can act on. */
function friendly(code: string): string {
  if (isNotConfirmed(code)) return "Confirm your email first: open the link we sent you.";
  if (/already|exists/i.test(code)) return "That email already has an account. Sign in instead.";
  if (/invalid.*(credentials|login)/i.test(code)) return "Wrong email or password.";
  if (/same_password/i.test(code)) return "Pick a password different from your current one.";
  if (/reauthentication/i.test(code))
    return "For your security, request a new reset link and try again.";
  if (/weak|password.*(short|least)/i.test(code))
    return `Use a password of at least ${String(MIN_PASSWORD_LENGTH)} characters.`;
  if (/invalid.*email|email.*invalid/i.test(code))
    return "That doesn't look like an email address.";
  if (/rate_limit|security purposes|too many/i.test(code))
    return "Too many emails just now. Wait a minute and try again.";
  if (/expired|invalid_link|access_denied|otp/i.test(code))
    return "That link has expired or was already used. Request a new one.";
  if (/offline/i.test(code)) return "Google sign-in isn't available offline.";
  return "Something went wrong. Try again.";
}

/** Where email links land: sign-up confirmations on sign-in (which moves on to the app). */
const CONFIRM_PATH = "/signin";
const RESET_PATH = "/reset-password";

function origin(): string {
  return window.location.origin;
}

/**
 * The error an email link brought back (`#error_code=otp_expired…` or the same in the query),
 * read once at startup before the auth client tidies the URL.
 */
function readLinkError(): string | null {
  if (typeof window === "undefined") return null;
  const params = new URLSearchParams(window.location.hash.slice(1));
  const query = new URLSearchParams(window.location.search);
  const code =
    params.get("error_code") ??
    params.get("error") ??
    query.get("error_code") ??
    query.get("error");
  return code === null || code === "" ? null : friendly(code);
}

const LINK_ERROR = readLinkError();
/** The page the link opened; the error shows there until the person moves on, then never again. */
const LANDING_PATH = typeof window === "undefined" ? "" : window.location.pathname;
let leftLandingPage = false;

/** The router reports every page change, so leaving the landing page retires its link error. */
export function noteRoute(pathname: string): void {
  if (pathname !== LANDING_PATH) leftLandingPage = true;
}

function onLandingPage(error: string | null): string | null {
  if (window.location.pathname !== LANDING_PATH) leftLandingPage = true;
  return leftLandingPage ? null : error;
}

const AFTER_SIGN_IN = "/app";

class SupabaseAuthClient implements AuthClient {
  private readonly client: ReturnType<typeof createClient>;

  constructor(url: string, anonKey: string) {
    this.client = createClient(url, anonKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    });
  }

  private toSession(
    session: {
      access_token: string;
      user: { id: string; email?: string; user_metadata: Record<string, unknown> };
    } | null,
  ): Session | null {
    if (session === null) return null;
    const meta = session.user.user_metadata;
    const name = meta.full_name ?? meta.name;
    return {
      accessToken: session.access_token,
      user: {
        id: session.user.id,
        email: session.user.email ?? null,
        name: typeof name === "string" ? name : null,
      },
    };
  }

  async current(): Promise<Session | null> {
    const { data } = await this.client.auth.getSession();
    return this.toSession(data.session);
  }

  subscribe(listener: (session: Session | null) => void): () => void {
    const { data } = this.client.auth.onAuthStateChange((_event, session) => {
      listener(this.toSession(session));
    });
    return () => {
      data.subscription.unsubscribe();
    };
  }

  async signUp(email: string, password: string): Promise<SignUpResult> {
    const { data, error } = await this.client.auth.signUp({
      email,
      password,
      options: { emailRedirectTo: `${origin()}${CONFIRM_PATH}` },
    });
    if (error !== null) {
      const code = error.code ?? error.message;
      // A repeat sign-up within the minute: the first email is on its way (see isEmailRateLimit).
      if (isEmailRateLimit(code)) return "check-email";
      throw new AuthFailure(code);
    }
    // Confirmations on (SPEC): no session until the emailed link is opened. Supabase answers an
    // email that already has an account the same way, so sign-up never reveals who is registered.
    return data.session === null ? "check-email" : "signed-in";
  }

  async signIn(email: string, password: string): Promise<void> {
    const { error } = await this.client.auth.signInWithPassword({ email, password });
    if (error !== null) throw new AuthFailure(error.code ?? error.message);
  }

  async resendConfirmation(email: string): Promise<void> {
    const { error } = await this.client.auth.resend({
      type: "signup",
      email,
      options: { emailRedirectTo: `${origin()}${CONFIRM_PATH}` },
    });
    if (error !== null && !isEmailRateLimit(error.code ?? error.message))
      throw new AuthFailure(error.code ?? error.message);
  }

  async requestPasswordReset(email: string): Promise<void> {
    const { error } = await this.client.auth.resetPasswordForEmail(email, {
      redirectTo: `${origin()}${RESET_PATH}`,
    });
    if (error !== null && !isEmailRateLimit(error.code ?? error.message))
      throw new AuthFailure(error.code ?? error.message);
  }

  async updatePassword(password: string): Promise<void> {
    const { error } = await this.client.auth.updateUser({ password });
    if (error !== null) throw new AuthFailure(error.code ?? error.message);
  }

  linkError(): string | null {
    return onLandingPage(LINK_ERROR);
  }

  async signInWithGoogle(): Promise<void> {
    const { error } = await this.client.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${origin()}${AFTER_SIGN_IN}` },
    });
    if (error !== null) throw new AuthFailure(error.code ?? error.message);
  }

  async signInWithGoogleIdToken(token: string, nonce: string): Promise<void> {
    const { error } = await this.client.auth.signInWithIdToken({
      provider: "google",
      token,
      nonce,
    });
    if (error !== null) throw new AuthFailure(error.code ?? error.message);
  }

  async refresh(): Promise<Session | null> {
    const { data, error } = await this.client.auth.refreshSession();
    return error === null ? this.toSession(data.session) : null;
  }

  async signOut(): Promise<void> {
    await this.client.auth.signOut();
  }
}

const REPLAY_KEY = "lineup.replay.session";

function readReplaySession(): Session | null {
  try {
    const raw = localStorage.getItem(REPLAY_KEY);
    return raw === null ? null : (JSON.parse(raw) as Session);
  } catch {
    return null;
  }
}

/** Replay stand-in for the emailed link: the one-time token in the fragment (server ReplayAuth). */
function takeReplayLinkToken(): string | null {
  if (typeof window === "undefined") return null;
  const token = new URLSearchParams(window.location.hash.slice(1)).get("replay_token");
  if (token !== null)
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
  return token;
}

interface ReplayAnswer {
  error?: string;
  status?: SignUpResult;
  accessToken?: string;
  user?: SessionUser;
}

class ReplayAuthClient implements AuthClient {
  private readonly listeners = new Set<(session: Session | null) => void>();
  private linkFailure: string | null = null;
  /** Opening an email link signs in before the first current(), as supabase-js does. */
  private readonly ready: Promise<void>;

  constructor() {
    const token = takeReplayLinkToken();
    this.ready =
      token === null
        ? Promise.resolve()
        : this.call("verify", { token })
            .then((body) => {
              this.adopt(body);
            })
            .catch((caught: unknown) => {
              this.linkFailure =
                caught instanceof AuthFailure ? caught.message : friendly("invalid_link");
            });
  }

  private set(session: Session | null): void {
    try {
      if (session === null) localStorage.removeItem(REPLAY_KEY);
      else localStorage.setItem(REPLAY_KEY, JSON.stringify(session));
    } catch {
      // Storage blocked: the session lives until reload.
    }
    for (const listener of this.listeners) listener(session);
  }

  async current(): Promise<Session | null> {
    await this.ready;
    return readReplaySession();
  }

  subscribe(listener: (session: Session | null) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private async call(path: string, body: unknown, token?: string): Promise<ReplayAnswer> {
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (token !== undefined) headers.authorization = `Bearer ${token}`;
    const response = await fetch(`/api/__test/auth/${path}`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    });
    const answer = (await response.json()) as ReplayAnswer;
    if (!response.ok) throw new AuthFailure(answer.error ?? "unknown");
    return answer;
  }

  private adopt(answer: ReplayAnswer): void {
    if (answer.accessToken === undefined || answer.user === undefined)
      throw new AuthFailure("unknown");
    this.set({ accessToken: answer.accessToken, user: answer.user });
  }

  async signUp(email: string, password: string): Promise<SignUpResult> {
    await this.call("signup", { email, password, redirectTo: `${origin()}${CONFIRM_PATH}` });
    return "check-email";
  }

  async signIn(email: string, password: string): Promise<void> {
    this.adopt(await this.call("signin", { email, password }));
  }

  signInWithGoogle(): Promise<void> {
    return Promise.reject(new AuthFailure("offline"));
  }

  signInWithGoogleIdToken(): Promise<void> {
    return Promise.reject(new AuthFailure("offline"));
  }

  async resendConfirmation(email: string): Promise<void> {
    await this.call("resend", { email, redirectTo: `${origin()}${CONFIRM_PATH}` });
  }

  async requestPasswordReset(email: string): Promise<void> {
    await this.call("recover", { email, redirectTo: `${origin()}${RESET_PATH}` });
  }

  async updatePassword(password: string): Promise<void> {
    const session = readReplaySession();
    if (session === null) throw new AuthFailure("invalid_link");
    await this.call("password", { password }, session.accessToken);
  }

  linkError(): string | null {
    return onLandingPage(this.linkFailure);
  }

  refresh(): Promise<Session | null> {
    this.set(null);
    return Promise.resolve(null);
  }

  signOut(): Promise<void> {
    this.set(null);
    return Promise.resolve();
  }
}

function createAuth(): AuthClient {
  if (import.meta.env.VITE_LINEUP_MODE === "replay") return new ReplayAuthClient();
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
  if (url === undefined || url === "" || anonKey === undefined || anonKey === "")
    throw new Error("VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY must be set");
  return new SupabaseAuthClient(url, anonKey);
}

export const auth: AuthClient = createAuth();
