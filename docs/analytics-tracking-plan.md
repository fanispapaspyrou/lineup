# PostHog analytics tracking plan

Analytics is inactive until `VITE_POSTHOG_KEY` is set. The project key is a public client key; never use a personal API key in the browser.

## Setup

1. Create a PostHog project, preferably EU Cloud for Lineup's EU audience.
2. In Vercel set:
   - `VITE_POSTHOG_KEY` to the PostHog project API key.
   - `VITE_POSTHOG_HOST` to `/ingest/eu` for EU Cloud or `/ingest/us` for US Cloud.
3. Redeploy. Browser events go to the same-origin `/ingest/...` path and Vercel proxies them to PostHog, so the existing CSP `connect-src 'self'` continues to work.
4. Before enabling in production, the team should confirm its GDPR/ePrivacy consent approach. This instrumentation avoids autocapture and session replay, but analytics storage and pseudonymous user IDs can still require consent or a documented legitimate-interest assessment depending on the team's legal guidance.

## Events

| Event                     | When                                                             | Properties                                            |
| ------------------------- | ---------------------------------------------------------------- | ----------------------------------------------------- |
| `$pageview`               | Each client-side route change                                    | `path`, sanitized `$current_url` without query string |
| `account_created`         | Email signup reaches the confirmation-email state                | `method`                                              |
| `signed_in`               | Email or Google credential sign-in succeeds                      | `method`                                              |
| `signin_redirect_started` | Legacy Google redirect flow starts                               | `method`                                              |
| `profile_saved`           | Onboarding/profile form saves successfully                       | `editing`                                             |
| `event_status_changed`    | User saves, marks going, dismisses, removes or restores an event | `event_id`, `event_type`, `status`, `score`, `view`   |

Signed-in users are identified by their Supabase user UUID. No email, display name, profile text, interests, goals, social URL, event title or free-form user content is sent. Autocapture, pageleave capture and session replay are disabled.

## Validation

With a test project key set locally, open the app, filter PostHog activity by the test distinct ID, and confirm each event above fires once per action. Also confirm the network calls use the same-origin `/ingest/...` path and no query strings or form values appear in event properties.
