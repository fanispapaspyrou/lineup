import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../db/database.types.js";
import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";

/** A signed-in user, from a verified access token. */
export interface AuthUser {
  id: string;
  email: string | null;
  /** From the identity provider (Google's full name), for prefilling onboarding. */
  name: string | null;
}

/** Verifies the bearer token on API requests (SPEC "Every external call behind an interface"). */
export interface Auth {
  /** The token's user, or null when it is missing, expired or forged. */
  verify(accessToken: string): Promise<AuthUser | null>;
}

function metadataName(metadata: Record<string, unknown> | undefined): string | null {
  const name = metadata?.full_name ?? metadata?.name;
  return typeof name === "string" && name.trim() !== "" ? name.trim() : null;
}

/** Live: Supabase Auth checks the JWT (signature, expiry, revoked sessions). */
export class SupabaseAuth implements Auth {
  private readonly client: SupabaseClient<Database>;

  constructor(url: string, anonKey: string) {
    this.client = createClient<Database>(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  }

  async verify(accessToken: string): Promise<AuthUser | null> {
    const { data, error } = await this.client.auth.getUser(accessToken);
    if (error !== null) return null;
    return {
      id: data.user.id,
      email: data.user.email ?? null,
      name: metadataName(data.user.user_metadata),
    };
  }
}

interface ReplayAccount {
  user: AuthUser;
  salt: Buffer;
  hash: Buffer;
  confirmed: boolean;
}

/** Supabase's own password floor (supabase/config.jsonc minimum_password_length). */
export const MIN_PASSWORD_LENGTH = 8;

export class AuthError extends Error {
  override name = "AuthError";
  readonly code:
    | "invalid_credentials"
    | "weak_password"
    | "invalid_email"
    | "email_not_confirmed"
    | "invalid_link"
    | "invalid_redirect";

  constructor(code: AuthError["code"]) {
    super(code);
    this.code = code;
  }
}

/** A sign-up confirmation or password-reset email, as Supabase Auth would send it. */
export interface AuthMail {
  to: string;
  kind: "signup" | "recovery";
  /** Where the email's button leads: the app page, with the one-time token in the fragment. */
  link: string;
}

export interface ReplaySession {
  accessToken: string;
  user: AuthUser;
}

function redirectUrl(redirectTo: string): URL {
  try {
    const url = new URL(redirectTo);
    if (url.protocol === "http:" || url.protocol === "https:") return url;
  } catch {
    // fall through
  }
  throw new AuthError("invalid_redirect");
}

/**
 * Replay mode: email/password accounts in memory, served by /api/__test/auth/* (404 in live), so
 * E2E sign-up stays offline. Mirrors the Supabase rules that matter here: 8+ char password, email
 * confirmation before the first session, and answers that never reveal whether an email has an
 * account. Emails land in `mail` instead of an inbox.
 */
export class ReplayAuth implements Auth {
  private readonly accounts = new Map<string, ReplayAccount>();
  private readonly tokens = new Map<string, AuthUser>();
  /** One-time email link tokens: the account's email and what the link does. */
  private readonly links = new Map<string, { email: string; kind: AuthMail["kind"] }>();
  readonly mail: AuthMail[] = [];
  /** Lets the replay store learn each account's email, as Supabase keeps it in auth.users. */
  private readonly onSignUp: ((user: AuthUser) => void) | undefined;

  constructor(onSignUp?: (user: AuthUser) => void) {
    this.onSignUp = onSignUp;
  }

  private hash(password: string, salt: Buffer): Buffer {
    return scryptSync(password, salt, 32);
  }

  private static key(email: string): string {
    const key = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(key)) throw new AuthError("invalid_email");
    return key;
  }

  private static checkPassword(password: string): void {
    if (password.length < MIN_PASSWORD_LENGTH) throw new AuthError("weak_password");
  }

  private send(email: string, kind: AuthMail["kind"], redirectTo: string): void {
    const url = redirectUrl(redirectTo);
    const token = randomBytes(24).toString("base64url");
    this.links.set(token, { email, kind });
    url.hash = new URLSearchParams({ replay_token: token, type: kind }).toString();
    this.mail.push({ to: email, kind, link: url.toString() });
  }

  /**
   * Like Supabase with confirmations on: a new account gets a confirmation email and no session.
   * An existing unconfirmed account gets the email again; a confirmed one gets nothing. The answer
   * is the same either way, so sign-up can't be used to find out who has an account.
   */
  signUp(email: string, password: string, redirectTo: string): void {
    const key = ReplayAuth.key(email);
    ReplayAuth.checkPassword(password);
    redirectUrl(redirectTo);
    const existing = this.accounts.get(key);
    if (existing !== undefined) {
      if (!existing.confirmed) this.send(key, "signup", redirectTo);
      return;
    }
    const salt = randomBytes(16);
    const user: AuthUser = { id: randomUUID(), email: key, name: null };
    this.accounts.set(key, { user, salt, hash: this.hash(password, salt), confirmed: false });
    this.onSignUp?.(user);
    this.send(key, "signup", redirectTo);
  }

  signIn(email: string, password: string): ReplaySession {
    const account = this.accounts.get(email.trim().toLowerCase());
    if (account === undefined || !timingSafeEqual(account.hash, this.hash(password, account.salt)))
      throw new AuthError("invalid_credentials");
    if (!account.confirmed) throw new AuthError("email_not_confirmed");
    return this.issue(account.user);
  }

  /** Sends the confirmation email again, only to an account still waiting for it. */
  resendConfirmation(email: string, redirectTo: string): void {
    const key = ReplayAuth.key(email);
    redirectUrl(redirectTo);
    if (this.accounts.get(key)?.confirmed === false) this.send(key, "signup", redirectTo);
  }

  /** Sends a reset link when the email has an account; answers the same when it doesn't. */
  requestPasswordReset(email: string, redirectTo: string): void {
    const key = ReplayAuth.key(email);
    redirectUrl(redirectTo);
    if (this.accounts.has(key)) this.send(key, "recovery", redirectTo);
  }

  /** Opens an email link: one use only. Either kind proves the inbox, so both confirm it. */
  verifyLink(token: string): ReplaySession & { type: AuthMail["kind"] } {
    const link = this.links.get(token);
    const account = link === undefined ? undefined : this.accounts.get(link.email);
    if (link === undefined || account === undefined) throw new AuthError("invalid_link");
    this.links.delete(token);
    account.confirmed = true;
    return { ...this.issue(account.user), type: link.kind };
  }

  updatePassword(accessToken: string, password: string): void {
    const user = this.tokens.get(accessToken);
    const email = user?.email ?? null;
    const account = email === null ? undefined : this.accounts.get(email);
    if (account === undefined) throw new AuthError("invalid_link");
    ReplayAuth.checkPassword(password);
    account.salt = randomBytes(16);
    account.hash = this.hash(password, account.salt);
  }

  private issue(user: AuthUser): ReplaySession {
    const accessToken = `replay.${randomBytes(24).toString("base64url")}`;
    this.tokens.set(accessToken, user);
    return { accessToken, user };
  }

  verify(accessToken: string): Promise<AuthUser | null> {
    return Promise.resolve(this.tokens.get(accessToken) ?? null);
  }
}

/** The bearer token of a request, or null. */
export function bearerToken(request: Request): string | null {
  const header = request.headers.get("authorization");
  const match = header === null ? null : /^Bearer\s+(\S+)$/i.exec(header);
  return match?.[1] ?? null;
}
