import { afterEach, describe, expect, it, vi } from "vitest";
import { googleClientId, newNonce, sha256Hex } from "./google-identity.ts";

describe("Google sign-in nonce", () => {
  it("hashes the way Google expects (hex SHA-256)", async () => {
    expect(await sha256Hex("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  it("sends Google the hash of the raw nonce Supabase checks, and never repeats one", async () => {
    const first = await newNonce();
    const second = await newNonce();
    expect(first.raw).toMatch(/^[0-9a-f]{64}$/);
    expect(first.hashed).toBe(await sha256Hex(first.raw));
    expect(second.raw).not.toBe(first.raw);
  });
});

describe("googleClientId", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("keeps the redirect sign-in when this build has no client ID", () => {
    vi.stubEnv("VITE_LINEUP_MODE", "live");
    vi.stubEnv("VITE_GOOGLE_CLIENT_ID", " ");
    expect(googleClientId()).toBeNull();
  });

  it("uses Google's button when the build has a client ID, never in replay", () => {
    vi.stubEnv("VITE_GOOGLE_CLIENT_ID", " 123.apps.googleusercontent.com ");
    vi.stubEnv("VITE_LINEUP_MODE", "live");
    expect(googleClientId()).toBe("123.apps.googleusercontent.com");
    vi.stubEnv("VITE_LINEUP_MODE", "replay");
    expect(googleClientId()).toBeNull();
  });
});
