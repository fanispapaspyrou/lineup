type PostHogClient = typeof import("posthog-js").default;

let clientPromise: Promise<PostHogClient | null> | null = null;

export function analyticsConfigured(): boolean {
  return ((import.meta.env.VITE_POSTHOG_KEY ?? "") as string) !== "";
}

function host(): string {
  const configured = (import.meta.env.VITE_POSTHOG_HOST ?? "") as string;
  return configured === "" ? "/ingest/eu" : configured;
}

async function client(): Promise<PostHogClient | null> {
  if (!analyticsConfigured()) return null;
  clientPromise ??= import("posthog-js").then(({ default: posthog }) => {
    posthog.init(import.meta.env.VITE_POSTHOG_KEY as string, {
      api_host: host(),
      autocapture: false,
      capture_pageview: false,
      capture_pageleave: false,
      disable_session_recording: true,
      person_profiles: "identified_only",
      persistence: "localStorage",
      mask_all_element_attributes: true,
      mask_all_text: true,
    });
    return posthog;
  });
  return clientPromise;
}

export function track(event: string, properties: Record<string, unknown> = {}): void {
  void client().then((posthog) => posthog?.capture(event, properties));
}

export function trackPageview(pathname: string): void {
  track("$pageview", {
    path: pathname,
    $current_url: `${window.location.origin}${pathname}`,
  });
}

export function identifyUser(userId: string): void {
  void client().then((posthog) => posthog?.identify(userId));
}

export function resetAnalytics(): void {
  void client().then((posthog) => posthog?.reset());
}
