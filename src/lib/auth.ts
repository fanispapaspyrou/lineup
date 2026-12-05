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

export interface AuthClient {
  current(): Promise<Session | null>;
  /** Called with the new session (or null) whenever it changes. Returns an unsubscribe. */
  subscribe(listener: (session: Session | null) => void): () => void;
  signUp(email: string, password: string): Promise<void>;
  signIn(email: string, password: string): Promise<void>;
  signInWithGoogle(): Promise<void>;
  /** A fresh token after a 401, or null when the session is gone. */
  refresh(): Promise<Session | null>;
  signOut(): Promise<void>;
}

export class AuthFailure extends Error {
  override name = "AuthFailure";
}

/** Supabase and replay error codes, in words a person can act on. */
function friendly(code: string): string {
  if (/already|email_taken|exists/i.test(code))
    return "That email already has an account. Sign in instead.";
  if (/invalid.*(credentials|login)/i.test(code)) return "Wrong email or password.";
  if (/weak|password.*(6|short|least)/i.test(code))
    return "Use a password of at least 6 characters.";
  if (/invalid.*email|email.*invalid/i.test(code))
    return "That doesn't look like an email address.";
  return "Something went wrong. Try again.";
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

  async signUp(email: string, password: string): Promise<void> {
    const { data, error } = await this.client.auth.signUp({ email, password });
    if (error !== null) throw new AuthFailure(friendly(error.code ?? error.message));
    // Email confirmation is off (SPEC), so a session comes back; without one the email is taken.
    if (data.session === null) throw new AuthFailure(friendly("email_taken"));
  }

  async signIn(email: string, password: string): Promise<void> {
    const { error } = await this.client.auth.signInWithPassword({ email, password });
    if (error !== null) throw new AuthFailure(friendly(error.code ?? error.message));
  }

  async signInWithGoogle(): Promise<void> {
    const { error } = await this.client.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}${AFTER_SIGN_IN}` },
    });
    if (error !== null) throw new AuthFailure(friendly(error.message));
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

class ReplayAuthClient implements AuthClient {
  private readonly listeners = new Set<(session: Session | null) => void>();

  private set(session: Session | null): void {
    try {
      if (session === null) localStorage.removeItem(REPLAY_KEY);
      else localStorage.setItem(REPLAY_KEY, JSON.stringify(session));
    } catch {
      // Storage blocked: the session lives until reload.
    }
    for (const listener of this.listeners) listener(session);
  }

  current(): Promise<Session | null> {
    return Promise.resolve(readReplaySession());
  }

  subscribe(listener: (session: Session | null) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private async post(path: string, email: string, password: string): Promise<void> {
    const response = await fetch(`/api/__test/auth/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    const body = (await response.json()) as {
      error?: string;
      accessToken?: string;
      user?: SessionUser;
    };
    if (!response.ok || body.accessToken === undefined || body.user === undefined)
      throw new AuthFailure(friendly(body.error ?? "unknown"));
    this.set({ accessToken: body.accessToken, user: body.user });
  }

  signUp(email: string, password: string): Promise<void> {
    return this.post("signup", email, password);
  }

  signIn(email: string, password: string): Promise<void> {
    return this.post("signin", email, password);
  }

  signInWithGoogle(): Promise<void> {
    return Promise.reject(new AuthFailure("Google sign-in isn't available offline."));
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
