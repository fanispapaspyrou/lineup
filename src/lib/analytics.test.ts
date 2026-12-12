import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  analyticsChoice,
  chooseAnalytics,
  setAnalyticsUser,
  trackOnSuccess,
  trackPageview,
} from "./analytics.ts";

function storage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  };
}
const send = vi.fn<typeof fetch>();
const saved = () => trackOnSuccess("profile_saved", { editing: false });

describe("optional analytics", () => {
  beforeEach(() => {
    vi.stubEnv("VITE_LINEUP_MODE", "live");
    vi.stubEnv("VITE_POSTHOG_KEY", "phc_test");
    vi.stubEnv("VITE_POSTHOG_HOST", "");
    vi.stubGlobal(
      "window",
      Object.assign(new EventTarget(), {
        location: {
          origin: "https://www.meetlineup.app",
          search: "?code=secret",
          hash: "#token=private",
        },
      }),
    );
    vi.stubGlobal("localStorage", storage());
    vi.stubGlobal("sessionStorage", storage());
    vi.stubGlobal("fetch", send.mockResolvedValue(new Response()));
  });
  afterEach(() => {
    setAnalyticsUser(null);
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    send.mockReset();
  });

  it.each([
    ["VITE_POSTHOG_KEY", ""],
    ["VITE_POSTHOG_KEY", "phx_personal"],
    ["VITE_POSTHOG_HOST", "https://other.invalid"],
    ["VITE_LINEUP_MODE", "replay"],
  ])("stays off for %s=%s even with prior consent", (key, value) => {
    chooseAnalytics("allow");
    vi.stubEnv(key, value);
    expect(analyticsChoice()).toBe("off");
    saved()();
    expect(send).not.toHaveBeenCalled();
  });

  it("fails closed when the browser blocks storage", () => {
    vi.stubGlobal("localStorage", undefined);
    expect(analyticsChoice()).toBe("off");
    expect(chooseAnalytics("allow")).toBe(false);
    saved()();
    expect(send).not.toHaveBeenCalled();
  });

  it("sends a single clean view, excluding unknown paths, credentials and recovery", () => {
    trackPageview("/");
    chooseAnalytics("decline");
    trackPageview("/app");
    chooseAnalytics("allow");
    trackPageview("/reset-password");
    trackPageview("/unknown/secret");
    trackPageview("/app/");
    expect(send).toHaveBeenCalledTimes(1);
    const [path, init] = send.mock.calls[0] ?? [];
    expect(path).toBe("/ingest/eu");
    expect(init).toMatchObject({
      credentials: "omit",
      referrerPolicy: "no-referrer",
      headers: { Authorization: "Bearer phc_test" },
    });
    expect(init?.body).toContain('"$current_url":"https://www.meetlineup.app/app"');
    expect(init?.body).not.toMatch(/secret|private/);
  });

  it("drops delayed successes across consent and account changes", () => {
    setAnalyticsUser("first");
    const before = saved();
    chooseAnalytics("allow");
    before();
    const old = saved();
    setAnalyticsUser(null);
    setAnalyticsUser("second");
    old();
    const pending = saved();
    chooseAnalytics("decline");
    chooseAnalytics("allow");
    pending();
    expect(send).not.toHaveBeenCalled();
    saved()();
    expect(send.mock.calls[0]?.[1]?.body).toContain('"distinct_id":"second"');
  });

  it("attributes signup to the first consenting public page and clears it on logout", () => {
    chooseAnalytics("allow");
    trackPageview("/guides/athens-tech-scene");
    trackPageview("/hackathons");
    trackOnSuccess("signup_requested", { method: "email" })();
    expect(send.mock.calls[2]?.[1]?.body).toContain('"landing_path":"/guides/athens-tech-scene"');
    setAnalyticsUser("one");
    saved()();
    expect(send.mock.calls[3]?.[1]?.body).toContain('"landing_path":"/guides/athens-tech-scene"');
    setAnalyticsUser(null);
    trackPageview("/signup");
    expect(send.mock.calls[4]?.[1]?.body).not.toContain("landing_path");
    sessionStorage.setItem("lineup.analytics.landing", "/app?code=secret");
    trackPageview("/signup");
    expect(send.mock.calls[5]?.[1]?.body).not.toContain("secret");
  });

  it("starts fresh after missing a withdrawal in another tab", () => {
    localStorage.setItem("lineup.analytics", "decline");
    sessionStorage.setItem("lineup.analytics.visitor", "previous");
    sessionStorage.setItem("lineup.analytics.landing", "/hackathons");
    chooseAnalytics("allow");
    trackPageview("/guides");
    expect(send.mock.calls[0]?.[1]?.body).not.toMatch(/previous|hackathons/);
    expect(send.mock.calls[0]?.[1]?.body).toContain('"landing_path":"/guides"');
  });

  it("allows sign-in to acquire an ID and clears it on logout", () => {
    vi.stubEnv("VITE_POSTHOG_HOST", "/ingest/us");
    chooseAnalytics("allow");
    trackPageview("/");
    const guest = sessionStorage.getItem("lineup.analytics.visitor");
    expect(guest).toBeTruthy();
    const success = trackOnSuccess("signed_in", { method: "google" });
    setAnalyticsUser("member");
    success();
    expect(send.mock.calls[1]?.[0]).toBe("/ingest/us");
    expect(send.mock.calls[1]?.[1]?.body).toContain('"distinct_id":"member"');
    setAnalyticsUser(null);
    trackPageview("/");
    expect(send.mock.calls[2]?.[1]?.body).not.toContain("member");
    expect(sessionStorage.getItem("lineup.analytics.visitor")).not.toBe(guest);
  });
});
