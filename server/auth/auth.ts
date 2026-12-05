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
}

export class AuthError extends Error {
  override name = "AuthError";
  readonly code: "email_taken" | "invalid_credentials" | "weak_password" | "invalid_email";

  constructor(code: AuthError["code"]) {
    super(code);
    this.code = code;
  }
}

/**
 * Replay mode: email/password accounts in memory, served by /api/__test/auth/* (404 in live), so
 * E2E sign-up stays offline. Mirrors Supabase's rules that matter here (6+ char password, unique email).
 */
export class ReplayAuth implements Auth {
  private readonly accounts = new Map<string, ReplayAccount>();
  private readonly tokens = new Map<string, AuthUser>();
  /** Lets the replay store learn each account's email, as Supabase keeps it in auth.users. */
  private readonly onSignUp: ((user: AuthUser) => void) | undefined;

  constructor(onSignUp?: (user: AuthUser) => void) {
    this.onSignUp = onSignUp;
  }

  private hash(password: string, salt: Buffer): Buffer {
    return scryptSync(password, salt, 32);
  }

  signUp(email: string, password: string): { accessToken: string; user: AuthUser } {
    const key = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(key)) throw new AuthError("invalid_email");
    if (password.length < 6) throw new AuthError("weak_password");
    if (this.accounts.has(key)) throw new AuthError("email_taken");
    const salt = randomBytes(16);
    const user: AuthUser = { id: randomUUID(), email: key, name: null };
    this.accounts.set(key, { user, salt, hash: this.hash(password, salt) });
    this.onSignUp?.(user);
    return this.issue(user);
  }

  signIn(email: string, password: string): { accessToken: string; user: AuthUser } {
    const account = this.accounts.get(email.trim().toLowerCase());
    if (account === undefined || !timingSafeEqual(account.hash, this.hash(password, account.salt)))
      throw new AuthError("invalid_credentials");
    return this.issue(account.user);
  }

  private issue(user: AuthUser): { accessToken: string; user: AuthUser } {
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
