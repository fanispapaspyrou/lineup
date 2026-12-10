/**
 * Google Identity Services (SPEC "Auth"): Google's own sign-in button on our page returns an ID
 * token that Supabase verifies (`signInWithIdToken`), so Google's consent screen names our domain
 * instead of the Supabase project's. Without a client ID (replay, local dev) or when Google's script
 * won't load (blocked, offline), the page keeps the redirect sign-in.
 */
const GIS_SRC = "https://accounts.google.com/gsi/client";
const LOAD_TIMEOUT_MS = 8_000;

export interface GoogleCredential {
  credential: string;
}

export interface GoogleButtonOptions {
  type: "standard";
  theme: "outline" | "filled_black";
  size: "large";
  text: "continue_with" | "signup_with" | "signin_with";
  shape: "pill" | "rectangular";
  logo_alignment: "left" | "center";
  width: number;
  /** The app is in English, whatever the browser's language. */
  locale: "en";
}

export interface GoogleIdentity {
  initialize(config: {
    client_id: string;
    callback: (response: GoogleCredential) => void;
    /** SHA-256 of the raw nonce; Supabase gets the raw one and checks the token against it. */
    nonce: string;
    ux_mode: "popup";
    use_fedcm_for_button: boolean;
    itp_support: boolean;
  }): void;
  renderButton(parent: HTMLElement, options: GoogleButtonOptions): void;
}

declare global {
  interface Window {
    google?: { accounts?: { id?: GoogleIdentity } };
  }
}

/** The OAuth web client ID, when this build has one (never in replay mode). */
export function googleClientId(): string | null {
  if (import.meta.env.VITE_LINEUP_MODE === "replay") return null;
  const id = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;
  return id === undefined || id.trim() === "" ? null : id.trim();
}

let loading: Promise<GoogleIdentity> | null = null;

/** Loads Google's script once; rejects when it fails or takes too long, so the caller falls back. */
export function loadGoogleIdentity(): Promise<GoogleIdentity> {
  loading ??= new Promise<GoogleIdentity>((resolve, reject) => {
    const ready = () => window.google?.accounts?.id;
    const existing = ready();
    if (existing !== undefined) {
      resolve(existing);
      return;
    }
    const timer = window.setTimeout(() => {
      reject(new Error("Google sign-in took too long to load"));
    }, LOAD_TIMEOUT_MS);
    const script = document.createElement("script");
    script.src = GIS_SRC;
    script.async = true;
    script.onload = () => {
      window.clearTimeout(timer);
      const id = ready();
      if (id === undefined) reject(new Error("Google sign-in didn't start"));
      else resolve(id);
    };
    script.onerror = () => {
      window.clearTimeout(timer);
      reject(new Error("Google sign-in couldn't load"));
    };
    document.head.append(script);
  }).catch((error: unknown) => {
    loading = null; // a later visit may succeed (e.g. back online)
    throw error;
  });
  return loading;
}

/** Hex SHA-256, as Google expects the nonce it embeds in the ID token. */
export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** A fresh nonce: the hashed one goes to Google, the raw one to Supabase. */
export async function newNonce(): Promise<{ raw: string; hashed: string }> {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const raw = [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return { raw, hashed: await sha256Hex(raw) };
}
