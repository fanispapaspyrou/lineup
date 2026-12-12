# Optional PostHog analytics

Lineup uses the [PostHog Capture v1 API](https://posthog.com/docs/api/capture-v1). It sends only explicit events through a same-origin Vercel rewrite. No browser SDK, autocapture, screen recording or additional script is needed. Replay mode never sends events.

## Turn it on

1. Create a free [EU Cloud account](https://eu.posthog.com/signup) and a project named Lineup. Leave billing on the free plan.
2. In [project settings](https://posthog.com/docs/settings/projects) copy the public project token starting with `phc_`. Never use personal or secret API keys in a browser build.
3. In the Lineup Vercel project, open Settings → Environment Variables. Save that value as `VITE_POSTHOG_KEY` for Production. The default `VITE_POSTHOG_HOST` is `/ingest/eu`. Only a US Cloud project needs the override `/ingest/us`.
4. Redeploy the latest production build from main. To disable analytics for future builds, remove the token and redeploy.
5. In a private window, visit https://www.meetlineup.app, allow analytics, then sign in and save an event. In [PostHog Activity](https://posthog.com/docs/activity) look for `$pageview` and `event_status_changed`. If missing, inspect the POST to `/ingest/eu` and its per-event result. Local Vite does not run Vercel rewrites.

## What counts

| Event                     | When                                                                                                           | Properties                                       |
| ------------------------- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| `$pageview`               | First allowed page and subsequent route changes. Excludes password recovery, unknown paths and filter changes. | `path`, `$current_url` without query or fragment |
| `signup_requested`        | Email signup request accepted, even when confirmation is pending                                               | `method`                                         |
| `signed_in`               | Email or Google credential sign-in succeeds                                                                    | `method`                                         |
| `signin_redirect_started` | Fallback Google redirect starts                                                                                | `method`                                         |
| `profile_saved`           | Profile save succeeds. Filter by `editing=false` for onboarding.                                               | `editing`                                        |
| `event_status_changed`    | Server confirms a status change, including undo                                                                | `status`, `score`, `view`, `undo`                |

For signup attribution, break down `signup_requested` and first `profile_saved` events by `landing_path`. This is the first guide, guides index or homepage seen while signed out in the tab after opt-in. It resets on sign-out or withdrawal. A fresh tab has no previous page attribution.

The browser stores the choice locally. Visitors can change it on /privacy, also linked from the profile. Before consent there is no analytics ID or capture request. Signed-out visits use a random ID in tab storage. Signed-in events use the Supabase account UUID. These histories are deliberately separate, so anonymous signup requests cannot be counted as confirmed accounts or joined to users. No account email, form values, event IDs, titles, referrer, cookies or auth links are included. Network providers can still see connection metadata.

Delivery is best effort. A blocked request cannot prevent a save. Declining stops future captures and does not erase prior events. Existing first-party recommendation and active-day metrics run independently. Use those for totals since only consenting users appear in PostHog.
