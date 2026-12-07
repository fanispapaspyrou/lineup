# Lineup — Spec

## Goal

An installable PWA for ambitious tech people (students, builders, founders, engineers) who don't want to miss high-signal hackathons, conferences, meetups and competitions. Lineup scouts curated sources daily, extracts **verified** facts once per event, then scores every event 0–10 **for each user** with a one-line "Why this fits you". It is a personalized lineup with Save / Going / Dismiss, calendar export, add-by-link, email digests and an opt-in "Who's Going".

**Mode:** hackathon sprint, solo. Hard deadline **Monday 2026-12-07, 12:00 (Athens)**. Live demo at a meetup Monday evening. Demo devices: a phone (390×844, primary) and a laptop projector (1440×900).

## Users

- **Primary:** students, builders, founders and engineers who want a few strong events and not a firehose. They sign up in under 30 seconds and come back via digest emails.
- **Demo audience:** meetup attendees signing up live on their phones. So sign-up must not depend on sending email.

## Core flow (the one that must work)

Landing → Sign up (Google or email+password) → 30-second onboarding (city, optional age, formats, interests, goals, optional social link, Who's Going opt-in) → **loading skeletons while `POST /api/score` runs, LLM scores filled in within ~4 s** → act on events (Save / Going / Dismiss / Add to calendar) → paste a link to add an event → receive a digest of 8+/10 matches.

## In scope (Monday MVP)

1. **Auth + onboarding.** Supabase Auth with Google OAuth and email/password (email confirmation **off**, so nothing is rate-limited at the demo). The Google OAuth consent screen is published **without a custom logo**: for basic `openid/email/profile` scopes that goes live instantly, while uploading a logo triggers Google's manual verification (days). Onboarding is one screen with these fields:
   - display name (prefilled from Google or the email's local part; shown in Who's Going);
   - optional age (13–100; used to filter out age-limited opportunities you aren't eligible for);
   - city: **Athens** plus "Other / anywhere" (currently focused on Athens);
   - optional education/career stage (`high_school` / `undergrad` / `grad` / `early_career`);
   - opportunity types you're looking for (hackathons & competitions, fellowships & summer schools, scholarships & grants, internships, Erasmus & exchanges, conferences/meetups/workshops);
   - formats, as three toggles: in person nearby / online / willing to travel;
   - interests, as chips plus free text;
   - goals, 1–2 sentences, ≤ 280 chars;
   - an optional social link (LinkedIn / X / GitHub / site);
   - "Show me in Who's Going" (default **off**);
   - digest frequency (default weekly).

   All of it is editable later in Settings. When a user hits today's interactive AI re-scoring cap (`scoringCapped = true`), all matching-preference inputs (age, city, stage, opportunity types, formats, interests, goals) are disabled/locked in the UI until midnight UTC while non-scoring settings stay editable.

2. **Global ingestion pipeline** ported from `events_agent` and run by a CLI (`npm run scout`) from a GitHub Actions cron. It runs **once for everyone** (see "Ingestion").
3. **Personalized feed:**
   - each event card shows:
     - score 0–10, "Why it fits you", and an expandable **"Why this score?"** breakdown of the 4 rubric parts (`Topic fit 0–3`, `Payoff 0–3`, `Hands-on 0–2`, `Getting there 0–2`) plus any applied cap or eligibility note;
     - title, type, organiser, dates in the event's timezone, place/online;
     - access type (Open / Application required / Invite) with the application deadline and results date, plus selectivity as a factual side note when stated (never penalizing the score);
     - a red **"Not eligible"** badge on user-added events where the user does not meet hard eligibility limits (e.g. age or student status);
     - prizes and travel support (flights, stipends, paid accommodation/housing/stay) when known;
     - ⚠ unverified fields.
   - curated default: **For you** shows AI-scored eligible strong matches (**score ≥ 6**, plus any event Added by you) up front (paginated at 25), with lower-scored events tucked under a collapsed **"Show N lower-scored events (under 6)"** toggle at the bottom (paginated at 20). Scouted events that aren't AI-scored yet or where `eligible = false` stay out of **For you** (with a subtle `· N more checked overnight` count in the header); while the first scoring pass runs, loading skeletons render instead of fake heuristic numerals. If nothing reaches 6+, the closest lower-scored events appear directly with a clear note.
   - filters: profile-aware type chips (hides disabled opportunity types), profile-aware format chips (hides formats disabled in the user's profile), **"8+ only"**, **"Closing soon"** (application deadline within 14 days, soonest deadline first), Saved, Going, Dismissed. Cards with an application deadline in the next 14 days show a signal-orange **"Closes in N days"** pill.
   - actions: Save / Going / Dismiss, an **"Ask AI"** menu (opens the event + non-identifying profile context pre-filled in ChatGPT or Claude, or copies the prompt for Gemini / any AI at zero API cost), and a **Calendar** menu offering 1-tap **Google Calendar** (pre-filled template URL, no OAuth) plus **Apple / Outlook (`.ics`)** client-side download — and, whenever an opportunity has an `apply_deadline`, 1-tap **Deadline → Google Calendar** and **Deadline (`.ics`)** reminders too. In **Dismissed**, cards offer **Restore** and **Remove** (permanently hides the event via status `'hidden'`, with an Undo toast), plus a confirmed **Clear all** action.
   - clear scoring status: surfaces a plain-English banner whenever the user's daily interactive AI scoring limit is reached or the AI scoring service was temporarily unavailable.
4. **Add event by link:** paste a URL → canonicalize → check daily scoring cap (unless already cached for this user) → cache hit returns the stored event, otherwise fetch (Firecrawl fallback) + extract → confirm it is a real tech event (`is_tech_event = true` with concrete event details, rejecting homepages/repos/articles) → score for this user → card appears at the top of the feed, marked "Added by you". The title comes from the page itself (JSON-LD event name, else `og:title`, else `<title>`), so the extraction schema is the scout's. A link event is **private to the users who added it** (`user_links`): it never enters anyone else's feed, scoring or Who's Going, so a pasted page can't spam the room. If the scout later lists the same URL, the event is promoted to a scout event and becomes global. Normal scout passes never fetch link events; `npm run scout -- --reextract N` refreshes link events strictly through the SSRF-guarded fetcher (`SafeHttp`).
5. **Email digests via Resend:** fresh LLM scores ≥ 8 (never a Quick match) on opportunities the user could see in the feed (not dismissed, ended or hidden by format/travel) that weren't in an earlier digest, best first, at most 10 — plus a **"Closing soon from your Saved list"** section (or standalone nudge) for `saved` items whose `apply_deadline` is within 7 days. Sent daily (at most once per ~20 h, whichever cron run comes first) or weekly (Mondays in the user's city zone, UTC for "anywhere") or off; a digest with nothing new isn't sent. A **"Send digest now"** button in Settings for the demo (ignores the frequency). One-click unsubscribe: an HMAC-signed link (`GET` shows a confirm button that POSTs, since mail scanners prefetch links) plus `List-Unsubscribe` / `List-Unsubscribe-Post` headers (RFC 8058 `POST`); it sets the frequency to off without touching the profile hash. Resend is called over REST (`fetch`), no SDK.
6. **Who's Going (opt-in):** a card shows "N going" plus a list of display name + social link for users who marked Going **and** opted in. N counts opted-in goers only, so a user who leaves Who's Going off is neither shown nor counted (the privacy page promises this). Visible to signed-in users only. No chat.
7. **Installable PWA:** manifest, icons (192/512/maskable, an "l." mark), service worker caching the app shell (`vite-plugin-pwa` generateSW: precached shell + self-hosted fonts, navigation fallback never answers `/api/*`), mobile-first UI, iOS add-to-home-screen meta. Only `GET /api/feed` and `/api/me` are cached, network-first, so the last lineup opens offline; that cache is deleted on sign-out. `sw.js` is served `no-cache`. An in-app **"Install app"** button (landing hero and feed masthead) opens the browser's own install prompt where there is one (Chrome/Edge/Android), shows Share → Add to Home Screen steps on iOS, and is hidden where the app is installed or can't be (Firefox, in-app browsers). Clean landing page.

## Out of scope (Monday)

Telegram/Discord bots; in-app chat; AI chatbot for adding events (URL input only); Web Push (incl. iOS); Google Calendar OAuth sync; auto-registering; billing; reminders/status machine beyond Save/Going/Dismiss (the `events_agent` applied → accepted/rejected flow is not ported); magic links; admin UI; geocoding arbitrary cities; Eventbrite/Meetup sources.

## Architecture decisions

- **One repo, TypeScript everywhere (Node ≥ 24 for Vercel):** the SPA, API and ingestion CLI share types and the ported pipeline code.
- **Front end: React + Vite + Tailwind** (GSAP only if a motion need appears): fastest path to a polished mobile-first PWA.
- **API: one Vercel catch-all function (`api/[...route].ts`) → a framework-free router of Web `Request → Response` handlers** (`server/api/`). A `vercel.json` rewrite sends every `/api/:path*` to it, because Vercel on its own matches only one-segment paths to the catch-all. In dev and E2E the same router is mounted as Vite middleware, so there's no `vercel dev` (CLI not installed) and only one cold start. It also stays far under Hobby's function count limit. `vercel.json` sets `"functions": {"api/[...route].ts": {"maxDuration": 60}}` explicitly; without it Hobby's 10 s default kills add-by-link.
- **Supabase Postgres + Auth + RLS:** the browser uses supabase-js **for auth only**. All data goes through `/api`. User-scoped queries run with a Supabase client built from the **user's JWT**, so RLS enforces ownership. The service-role key is used only by ingestion, scoring and digests.
- **`Store` interface with two implementations:** `SupabaseStore` (prod) and `MemoryStore` (E2E/offline dev, seeded from fixtures). Docker isn't installed, so there's no local Supabase. A manual `npm run smoke:live` script exercises the real Supabase store.
- **Every external call behind an interface with a fake** (as in `events_agent`): `Http`, `LlmClient`, `Scraper`, `Mailer`, `Auth`. `LINEUP_MODE=replay` wires the fakes, giving deterministic offline runs with no scrapers, Resend or paid LLM calls.
- **Ingestion is global, scoring is per user:** facts are extracted once per URL and cached forever in `extractions`. Per-user scoring reads only the compact structured event card (~120 tokens), never the page.
- **Claude Haiku 5.5 (`claude-haiku-5-5`) with structured outputs for both extraction (`effort: high`, add-by-link at `medium`) and scoring (`effort: medium`, batches of 20).** The system prompt is sent with `cache_control`. Sonnet 5.5 escalation is kept for extraction but triggered **only by weak critical fields** (dates, access, deadline), at most 10 per run, since there is no per-user score at ingestion.
- **Rules first, LLM second, evidence required:** port `filter.ts` (with a global tech keyword list instead of personal keywords), evidence validation and date-quote checks from `extract.ts` unchanged in spirit. Anything unclear is shown as unverified, never guessed.
- **Curated city (`src/shared/cities.ts`):** focused on **Athens** (with lat/lng, country, IANA zone and metro aliases) plus "Other / anywhere". `luma-nearby` always runs for Athens (and any future curated city with ≥ 1 user).
- **Location tier computed per user at scoring time:** `online` / `local` (event city or nearest scouted city = user's city) / `country` / `abroad`, using the ported `normalize.ts` logic with the user's city as "home".
- **GitHub Actions cron** (daily 05:17 UTC + backup 15:47 UTC, `concurrency: scout`): ingest → score new events for all onboarded users → send due digests. Free, and the same pattern as `events_agent`.
- **Resend for email; Google OAuth + email/password for auth:** email sending is never on the sign-up path.
- **No Telegram, no Worker, no Turso:** the bot, webhook, reminders and libSQL store are not ported.

## Ingestion (global, cron/CLI)

1. **Fetch** from the ported adapters: `devpost`, `mlh`, `hacktrack`, `luma-nearby` (per active city), `luma` / `rss` / `ics` / `page`, and `github-list` (curated Markdown tables, 0 Firecrawl calls) from `config/sources.yaml`. Each source supports `cadence: daily | weekly` (default `daily`; weekly sources skip live runs when fetched < 6 days ago, tracked via `settings` key `source-last-run:<name>`). Athens users automatically get **AUEB Events (Athens)** (`page`, `city: athens`, daily) as a default local source alongside curated global weekly feeds covering student scholarships, fellowships, summer schools, Erasmus calls (`Opportunities for Youth`, `Opportunity Desk`) and European/remote SWE internships (`International SWE Internships`). A failure in one adapter only affects that adapter. Source health is tracked in `source_health`.
   - **Personal watched sources (`custom_sources` / `user_sources`):** users can follow up to **3** personal announcements pages, RSS feeds, `.ics` calendars, or Luma calendars on `/sources` (with 1-tap Remove + Undo; capped atomically in Postgres via `user_sources_max_limit`). Feeds/calendars are detected deterministically (0 LLM calls); arbitrary HTML pages run one cheap Haiku `source_check` call (max 5/user/day) rejecting single events (with a pointer to `/app`) and non-sources. Storage is globally deduplicated by `canonical_url` across watchers (keeping `fetch_url` for fetching and relative-link resolution), and late-joining watchers immediately receive already-discovered upcoming ready events. During the scout run, active watched sources and their links are polled strictly through raw SSRF-guarded `SafeHttp` (never Firecrawl, so private feed URLs never leak), skipping unchanged pages via SHA-256 `content_hash`, pre-filtering HTML/RSS links with free accent-folded Greek + English opportunity keywords, extracting up to 5 new matching links per source per run, linking `ready` events only to watching users via `user_links` (`via_source = true`, so they stay private under RLS yet still obey the user's profile filters and never show "Added by you"), and auto-pausing sources that fail 3 times in a row.
2. **Normalize + dedupe** by canonical URL, dedupe hash and (source, source_id). Date-only listings are zoned in the scouted city's zone (luma-nearby, or a `luma` / `ics` / `rss` / `page` feed given a `city` in `config/sources.yaml`). Otherwise they use the zone of a curated city their location certainly names, else UTC, and are flagged `timezone` unverified. Extraction uses the same fallback when a page states no zone. Atomic writes (insert-if-new, attempt counting, source streaks, monthly spend) are service-role-only SQL functions.
3. **Global rule filter (free):** wanted event types, a broad tech include list (AI, ML, software, developer, hackathon, startup, founder, data, robotics, cloud, security, product, web, mobile, design…), a small exclude list (spam terms), not ended, starts within 180 days. Listings without dates pass, so a later-dated event can become `ready`. The feed therefore also shows only events that start within 180 days, and such an event appears once it enters the window.
4. **Extract once per URL** with Haiku and a JSON schema. The schema contains every `events_agent` field with evidence + confidence, **minus `worth`**, **plus**:
   - `is_tech_event` (with evidence),
   - `participation` (solo / team / either), `skill_level` (beginner / intermediate / advanced / all), `selectivity`, `expected_size`, `perks` (interviews, accelerator, investor access…), each with evidence and kept only when the quote is on the page,
   - `summary`: ≤ 320 chars in a fixed order (what it is · who it's for · what you get · what it takes), facts from the page only. Code drops a summary whose numbers aren't on the page or that uses hype words (flagged `summary` unverified),
   - `tags`: ≤ 6 topic tags from a fixed vocabulary plus free tags.

   Validate in code as `events_agent` does. `travel_support` captures flights, travel stipends, and paid accommodation/housing/stay. Then set the status: `ready` / `closed` (ended or deadline passed) / `rejected` (not tech) / `extraction_failed` (after 3 attempts). Blocked pages use the Firecrawl fallback, then listing text. `npm run scout -- --reextract N` re-extracts up to N ready events (link events prioritized, then soonest scout events) after a prompt or schema change: 3 at a time (so at most 3 are out of the feed at once), always with a fresh LLM call, routing `origin = 'link'` events strictly through the SSRF-guarded fetcher (`SafeHttp`), and sharing the run's call, escalation and time limits with the normal pass; any it doesn't finish go back to `ready` unchanged. Run it outside the cron's times. A call that times out is logged at its worst-case cost (so the monthly cap never undercounts) and stops LLM work for the run without charging the event an attempt.

5. **Cost guards:** extraction stops starting new events after 15 minutes per run, so scoring and digests still fit the 45-minute Actions job; max LLM calls per run (default 150), Firecrawl pages per run/month (15 / 500), global monthly LLM cap `LLM_MONTHLY_BUDGET_USD` (default $10). It is checked before each call against the worst case and summed from `llm_calls`.

## Per-user scoring

- **Input:** the user profile (city + tier context, optional age, formats, interests, goals), their taste (up to 6 saved/going and 6 dismissed events: title, type, tags), plus up to 20 event cards per call, ordered by date then id: id, title, type, organiser, dates, days until start, place, **tier for this user**, distance from their city (curated cities), access, deadline and days left, cost, travel support, prizes, perks, eligibility, participation, skill level, selectivity, expected size, summary, tags, and the scoring-relevant unverified fields.
- **Output:** a structured array `{event_id, eligible (bool), fit (0–3), payoff (0–3), hands_on (0–2), logistics (0–2), reason: ≤ 140 chars}`. Selectivity is shown on cards as a factual side note and **never** penalized in the score. Instead, `eligible` is a hard gate: when `eligible = false` (e.g. outside a stated age or student-status requirement), code forces score `0` and hides scouted ineligible events from **For you** (user-added link events stay visible with a "Not eligible" badge). Otherwise code sums the 4 parts into 0–10, capped at **2** when `fit = 0` (off-topic), and applies the **"worth the flight?"** rule: if an event is `abroad` with no `travel_support` and `payoff < 2` (ordinary local meetup/hackathon abroad), `logistics` is forced to `0` and total is capped at **5**; extraordinary abroad programmes (`payoff ≥ 2`) or funded travel aren't capped. The 4 sub-scores and `eligible` flag are stored in `user_event_scores.parts`. Validation drops unknown ids, out-of-range parts and empty reasons; dropped events are retried once in the next batch. Distance alone caps logistics: for someone willing to travel, an abroad event with no travel support listed is at most 1 (up to 2 when funded); for anyone else abroad is 0 (at most 1 when funded); same country is at most 1. Hands-on counts residencies, accelerators and immersion programmes alongside builds and competitions.
- **Hard pre-filters (free):** skip ended, past-deadline, dismissed, or permanently removed (`hidden`) opportunities; keep opportunities with a future `apply_deadline` even when `starts_at` is null or > 180 days out; skip `abroad` unless "willing to travel"; skip online-only unless "online" is on; skip opportunity types unchecked in `profile.opportunity_types`; and skip clear age (`min_age`/`max_age`) or exclusive stage (`audience`) mismatches parsed from verified `eligibility` before calling Haiku (`$0.00`). A user with no curated city ("Other / anywhere") has no home: their in-person events are `abroad` but never hidden by the travel rule.
- **Internal heuristic pre-ranker:** interest overlap (whole words over tags, title, summary), tier (giving abroad events `+1` when the user is willing to travel or travel is funded) and how soon the event starts. Used **strictly internally** to pick which 50 unscored candidates get AI-scored first — heuristic numbers are never shown to users as fake match scores. User-added link events always rank ahead of the heuristic cut so they are scored first.
- **When it runs:**
  - **On onboarding or profile change, client-driven:** `PUT /me` saves the profile and returns immediately, with no LLM call. If the user has reached their daily interactive scoring cap, `PUT /me` refuses changes to scoring-relevant fields that require an uncached profile hash (`429 scoring_cap_reached`), while still allowing non-scoring edits (display name, social link, Who's Going, digest frequency) and reverting to any of the user's cached profile hashes. The feed page renders loading skeletons while `POST /api/score` runs in the background, scoring the top 50 candidates in **3 parallel batches of 20** at medium effort (~4–8 s), and cards appear once real AI scores arrive. Lower-ranked events are scored by the cron overnight.
  - **Cron:** new `ready` events × all onboarded users, one user at a time (passing `runId`, so scheduled/version-bump re-scores never consume a user's daily interactive cap); it stops starting new users after 20 minutes (the rest are scored next run or on their next visit), so digests always run inside the 45-minute job.
  - **Add-by-link:** that one event for that user (blocked cleanly with `score_cap` when the daily interactive cap is reached and the event isn't already scored for the user's current profile hash).

  Scores are cached by `(user_id, event_id, profile_hash)` (keeping the 3 most recently scored hashes per user via `prune_user_scores`): editing a profile and reverting it is an instant, zero-cost cache hit, and old profile scores never mix with new ones. The hash includes `SCORING_VERSION` (currently 6), `age`, `stage`, and `opportunity_types` and is recomputed on read, so bumping the version re-scores every user once.

- **Failure:** if the LLM is down, over budget, or the user hit their daily interactive cap, `POST /score` stores internal `model = 'heuristic'` markers so it doesn't spin in a retry loop (never downgrading an existing Haiku score for the same profile hash), hides those unscored scouted events from **For you** (counting them in `unscoredCount`), renders `—` / `"AI score pending"` on any user-added/saved/going card, and explains the situation in a clear banner. The cron upgrades them later.
- **Cost guards:** per-user interactive cap of **500 scored events/day** (25 interactive calls of 20 with `run_id IS NULL` in `llm_calls`; cron runs are bounded separately by `CRON_CANDIDATES` and the global budget) and 10 add-by-link extractions/day, plus the global monthly cap (each call reserves its worst case first, so parallel batches can't overshoot). `POST /api/score` is idempotent per (user, profile_hash): a repeat call while scores are fresh is a no-op. Back-of-envelope at medium effort in batches of 20: ~$0.008–$0.015 per 100 events, ~€0.10–€0.15 per user per month at ~30 new events a day (well under €1/month/user).

- **Next steps (not built):** structured goal choices in onboarding, reading an event's prizes/FAQ subpages, a second-pass summary check, and a hand-labelled eval set (≈30 events × 3 profiles) to measure score accuracy.

## Data model (Supabase Postgres; migrations in `supabase/migrations/`)

- `profiles`: id (= auth.users.id), display_name, age (smallint, nullable, 13–100), stage (high_school / undergrad / grad / early_career, nullable), opportunity_types (text[], non-empty), city_id (text, null = anywhere), formats (text[]: local / online / travel), interests (text[]), goals, social_url, show_going (bool, default false), digest_frequency (off / daily / weekly), profile_hash, onboarded_at, last_digest_at, created_at, updated_at.
- `events`: id, source, source_id, canonical_url (unique), dedupe_hash (unique, nullable), title, organiser, type (hackathon / conference / competition / meetup / workshop / fellowship / summer_school / scholarship / internship / erasmus / other), starts_at, ends_at, timezone, location_text, city, country, is_online, scouted_city_id, access_type, register_url, register_steps, apply_deadline, results_date, cost, travel_support, prizes, eligibility, min_age, max_age, audience (text[]), summary, participation, skill_level, selectivity, expected_size, perks, tags (text[]), unverified_fields (text[]), listing_text, status (pending_extraction / ready / closed / rejected / extraction_failed), extract_attempts, origin (scout / link), added_by (uuid, nullable), first_seen_at, updated_at. Unique also on (source, source_id).
- `extractions`: url (pk), content_hash, model, raw_json, input_tokens, output_tokens, cost_usd, created_at.
- `user_event_scores`: (user_id, event_id, profile_hash) pk, score, reason, parts (jsonb, nullable), model (haiku / heuristic), scored_at. Pruned to the latest 3 profile hashes per user (`prune_user_scores`).
- `user_event_status`: (user_id, event_id) pk, status (saved / going / dismissed / hidden), updated_at.
- `user_links`: (user_id, event_id) pk, added_at, via_source (bool, default false). Who added which link event (several users can add the same URL; `via_source = true` marks events surfaced by watched sources so they get private RLS visibility without bypassing profile filters or showing "Added by you").
- `custom_sources`: id, canonical_url (unique), fetch_url, kind (rss / ics / luma / page), title, content_hash, seen_urls (text[]), last_checked_at, consecutive_failures, paused_at, created_at, updated_at. Globally deduplicated personal watched sources.
- `user_sources`: (user_id, source_id) pk, added_at. Which users watch which custom source (max 3/user).
- `digests`: id, user_id, kind (scheduled / manual), event_ids (bigint[]), resend_id, status (sent / logged / failed), sent_at.
- `llm_calls`: id, run_id, user_id, purpose (extract / escalate / score / source_check), url, model, outcome, input_tokens, output_tokens, cost_usd, at.
- `runs`, `source_health`, `settings` (Firecrawl counters): as in `events_agent`.
- **RLS:**
  - `profiles`: a user selects and updates only their own row.
  - `events`: authenticated users may select `status = 'ready'` events that are scouted or in their own `user_links` (`can_see_event()`), through column grants that exclude `added_by`, `listing_text`, `extract_attempts` and `dedupe_hash`. The API derives "Added by you" server-side.
  - `profiles` CHECKs bound `display_name`, `social_url` (https only) and `interests`, because owners can write their row directly.
  - `user_event_scores` and `user_event_status`: own rows only; users may write their own status rows.
  - `digests`: own rows, read-only.
  - Everything else: no policies (service role only).
  - `user_links`: own rows, read-only (written by the server).
  - `user_sources`: own rows, select + delete (inserts go through the server after SSRF/Haiku verification).
  - `custom_sources`: authenticated users may select only rows present in their own `user_sources`.
  - Who's Going goes through `security definer` functions `event_goers(event_id)` (display_name + social_url of opted-in goers) and `event_going_counts(event_ids)` ("N going", opted-in goers only), both limited to events the caller can see.

## API (all under `/api`, JSON, JWT bearer)

`GET /me` (includes `age` and `scoringCapped`), `PUT /me` (onboarding + settings; saves and returns, never calls the LLM; returns `429 scoring_cap_reached` when capped and changing scoring fields to an uncached hash) · `POST /score` (background scoring of the top 50 unscored for the current profile) · `GET /feed?type=&format=&min=&view=` (returns `scoringPending`, `scoringState`, and `unscoredCount`) · `POST /events/:id/status` · `POST /events/dismissed/clear` (moves all dismissed events to `hidden`) · `POST /events/from-url` (answers newline-delimited JSON: a line per stage, Fetching → Reading → Scoring, then the result; 10/day per user, one at a time per user, returns `score_cap` when daily scoring cap is hit) · `GET /events/:id/goers` · `GET /sources` (user's watched sources + read-only summary of global curated feeds) · `POST /sources` (adds a watched source via SSRF-guarded fetch + deterministic feed detection or Haiku `source_check`; max 3/user, 5 checks/day) · `DELETE /sources/:id` (removes one watched source for the caller) · `POST /digest/send-now` (3/hour, one at a time per user) · `GET|POST /unsubscribe?token=` (HMAC-signed, no auth; POST is the mail client's one-click) · replay mode only: `POST /__test/auth/signup`, `POST /__test/auth/signin` (offline email/password accounts for E2E; the browser uses them instead of supabase-js when built with `LINEUP_MODE=replay`), `GET /__test/outbox`, `GET /__test/llm-calls`.

## External services

| Service                                  | Use                                                     | Access / tool                                                                         | Cost                               |
| ---------------------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------- | ---------------------------------- |
| Supabase                                 | Auth, Postgres, RLS                                     | `supabase` CLI via npx (migrations/db push; no Docker needed for remote), supabase-js | free tier                          |
| Vercel                                   | SPA + API hosting, custom domain                        | `vercel` CLI via npx or Git integration                                               | Hobby, free                        |
| Anthropic                                | extraction + scoring (Haiku 5.5, Sonnet 5.5 escalation) | `@anthropic-ai/sdk`, API key                                                          | ~$1–5 for the weekend, capped      |
| Firecrawl (optional)                     | blocked pages                                           | REST + `FIRECRAWL_API_KEY`                                                            | free 1,000 pages/mo, capped at 500 |
| Resend                                   | digests                                                 | REST/SDK + verified domain                                                            | free 3,000/mo, 100/day             |
| Google Cloud                             | OAuth client for Supabase Google sign-in                | console                                                                               | free                               |
| GitHub Actions                           | daily scout + scoring + digests                         | `gh` CLI                                                                              | free                               |
| Devpost / MLH / Luma / HackTrack / feeds | sources                                                 | public endpoints                                                                      | free                               |

## Failure handling

- **Source down / format changed:** that adapter fails alone and is recorded in `runs.errors` and `source_health`. Fixture tests catch format drift.
- **Event page blocked:** Firecrawl fallback (budgeted), then listing/feed text as weaker evidence (ported).
- **LLM down / refusal / invalid JSON:**
  - extraction: the event stays `pending_extraction`, with attempts counted as in `events_agent`;
  - scoring: unscored scouted events stay hidden until the cron scores them; user-added/saved cards show `—` ("AI score pending") and the feed shows a status banner;
  - add-by-link: a clear error with "Try again". The URL is not cached as failed unless the page was 404/410.
- **Slow AI response:**
  - scout extraction calls time out at 90 s (high effort, run from GitHub Actions);
  - `POST /score` has a 50 s budget: each call's deadline is what's left of it, and the retry pass for dropped ids runs only with ≥ 15 s left;
  - add-by-link has a 45 s overall budget (Vercel max duration set to 60 s): extraction gets 25 s and scoring 15 s, both at medium effort, and it shows staged progress (Fetching → Reading → Scoring);
  - onboarding scoring runs from the client while the feed shows loading skeletons until real AI scores arrive. A failed or slow `POST /score` shows a clear status banner and lets the cron finish scoring later.
- **Bad input to add-by-link:**
  - non-http(s), private/loopback/link-local IPs (SSRF guard, checked after DNS resolution and on every redirect), > 5 MB or non-HTML responses: refused with a message;
  - `is_tech_event != true` or missing concrete event details (e.g. company homepage, GitHub repo, blog post): "This doesn't look like a tech event page — paste the link to a specific event, hackathon, conference, or programme.";
  - a duplicate URL hits the cache, with no LLM call.
- **Resend not verified / down:**
  - while `MAIL_MODE=owner-only` (the default; set `MAIL_MODE=all` once the domain is verified), only `OWNER_EMAIL` receives mail and other digests are recorded with `status = 'logged'`. A logged digest counts as seen, so the cron doesn't log the same events every run;
  - missing `RESEND_API_KEY` / `RESEND_FROM` / `UNSUBSCRIBE_SECRET` disables digests only (Send now answers 503, the cron skips the step); the rest of the app runs;
  - send errors are recorded as `failed` and retried by the next cron;
  - "Send digest now" is limited to 3/hour per user; a send the mail service refused (`failed`) doesn't count.
- **Auth:** expired JWT → 401 → the client refreshes the session or shows sign-in. Google OAuth must be **published** (not in Testing) so any Google account can sign in, and published **without a custom logo** so no verification review is triggered.
- **Over budget:** extraction stops for the run, scoring falls back to the heuristic, add-by-link returns "Lineup is at its AI budget today; try later". Each case is logged once.

## Risks

- **Two days of runway:** milestones are ordered so a demo-able vertical slice exists by Sunday afternoon; email and PWA polish come last.
- **Deploy/DNS/OAuth surprises right before the demo:** all infrastructure (Supabase project, Vercel + domain + SSL, Resend DNS, Google OAuth redirect URIs) is created **by Sunday morning (end of M2)**. Every later milestone deploys to the real URL. Monday morning is bugfixes and phone rehearsal only.
- **Google OAuth verification:** uploading a consent-screen logo triggers a multi-day review. Publish with no logo.
- **Anthropic rate limits during a sign-up rush:** 2 scoring batches per user, plus the heuristic fallback when a call is rate-limited.
- **Live data thin at demo time:** seed production on **Saturday night**, re-run Sunday, and keep a replay fixture set that can seed a demo DB (`npm run seed:fixtures`) as a fallback.
- **Domain bought this weekend:** DNS/Resend verification may lag. The `MAIL_MODE=owner-only` fallback keeps "Send digest now" demo-able to your own inbox.
- **`luma-nearby` is undocumented** and may change; Devpost blocks event pages (listing fallback is ported).
- **Vercel Node version:** `events_agent` targets Node 26. The ported code must run on Vercel's latest supported Node; pin `engines` accordingly.
- **MemoryStore drifting from SupabaseStore:** a shared contract test suite runs against MemoryStore in CI and against Supabase via `npm run smoke:live`.

## Milestones

| #     | Milestone                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Target                      |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| M0    | Project setup: scaffold, checks, Playwright smoke, hooks, AGENTS.md                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Sat 5 Dec                   |
| M1 ✅ | Port the pipeline: sources + fixtures, normalize, filter, page/http/firecrawl, extraction (no worth; +summary/tags/is_tech), LLM + budget; `Store` interface + MemoryStore + SupabaseStore; migrations; `npm run scout` + replay. **Seed the live DB.**                                                                                                                                                                                                                                                                                                                                                              | Sat night                   |
| M2 ✅ | Auth (Google + email/password), onboarding, per-user scoring (`POST /score`, 2×25 batches, heuristic fallback, profile hash), `/api` router, Vite middleware. **Infra live:** Supabase project + migrations, Vercel project with `vercel.json` maxDuration 60, domain + SSL, Resend domain DNS, Google OAuth (published, no logo) with prod redirect URIs, GH Actions secrets. From here on every milestone deploys to the real URL. **Done:** code merged, prod verified (API live, env vars, Supabase auth incl. www redirect, Google OAuth, Resend domain verified, scout cron run green).                        | Sun morning                 |
| M3 ✅ | Feed UI: cards, filters, Save/Going/Dismiss, `.ics`, empty/loading/error states (frontend-workflow + impeccable). **Done:** merged, live on www.meetlineup.app; `POST /api/events/:id/status` served in prod after a `vercel.json` rewrite sends every `/api/:path*` to the catch-all (Vercel matched only one-segment paths); `smoke:live` green incl. status writes under RLS.                                                                                                                                                                                                                                     | Sun midday                  |
| M4 ✅ | Add-by-link (SSRF guard, cache, staged progress) + Who's Going. **Done:** SSRF-guarded fetcher (connect-time address check, every redirect re-checked), canonical-URL cache, NDJSON stage stream, link events private to their adders (`user_links`, RLS) until the scout lists them, "N going" + goers list for opted-in goers; migration live, `smoke:live` green incl. goers and link privacy.                                                                                                                                                                                                                    | Sun afternoon               |
| M5 ✅ | Digests (Resend, cron, Send now, unsubscribe), PWA (manifest, icons, SW), landing page. **Done:** merged and live on www.meetlineup.app. Landing page shipped with the UI redesign ("festival bill"; fonts self-hosted in `public/fonts` so the SW caches them). Send now mailed a real digest in prod; signed unsubscribe (GET confirms, POST unsubscribes); cron digest step runs with the mail secrets (`MAIL_MODE=all` in Vercel and Actions); refused sends don't count toward the 3/hour cap; PWA passes Chrome's installability check, plus an in-app "Install app" button; `smoke:live` green incl. digests. | Sun evening                 |
| M6    | Bugfixes and rehearsal only: final live scout run, phone PWA install test, Google + email sign-up on a real phone, add-by-link, Send digest now. No new infrastructure.                                                                                                                                                                                                                                                                                                                                                                                                                                              | Mon morning (done by 12:00) |

## End-to-end acceptance test (`npm run e2e`, `LINEUP_MODE=replay`, fully offline)

Fixtures: 6 ready events in MemoryStore, with recorded scoring responses for profile "Athens, local + online, AI + robotics". The events are:

- (a) an online AI hackathon, open, score 9;
- (b) an Athens robotics competition, application with a deadline and results date, score 8;
- (c) an Athens AI meetup, score 6;
- (d) a Berlin conference with no travel support, abroad (hidden: travel off);
- (e) an online design meetup, score 2;
- (f) an ended event (never shown).

Plus one recorded page + extraction for `https://example.test/events/robotics-summit`.

1. Open `/` → landing shows the headline and a "Get started" button → click it.
2. Sign up with email `alex@example.test` / password → onboarding: city Athens, formats local + online, interests AI and robotics, goals "Win a robotics competition this year", social `https://github.com/alex`, Who's Going **on** → Continue.
3. The feed shows loading skeletons while `POST /api/score` runs, then the strong lineup shows (a), (b), (c) in that order by score, while (e) (score 2) sits under the collapsed "Show 1 lower-scored event (under 6)" toggle; (d) and (f) are absent. Card (a) shows "9", its "Why it fits you" text, and expands its 4 sub-scores on "Why this score?". Card (b) shows "Application required", its deadline and its results date.
4. Filter "8+ only" → only (a) and (b) remain. Clear the filter. Profile-disabled format chips (Travel) are hidden.
5. Click "Add to calendar" on (b) → menu offers a pre-filled **Google Calendar** link (`action=TEMPLATE`) and **Apple / Outlook (.ics)**, which downloads a `.ics` file containing `SUMMARY:` with (b)'s title and the correct `DTSTART`. Clicking **Ask AI** offers pre-filled **Open in ChatGPT** / **Open in Claude** links and **Copy prompt (Gemini / any AI)**.
6. Paste `https://example.test/events/robotics-summit` into Add by link → the card appears marked "Added by you" with a score and reason. Paste the same URL again → "Already in your lineup", and `/__test/llm-calls` shows exactly 1 extraction call for that URL.
7. Click Going on (b) → it shows "1 going". In a second browser context, sign up `sam@example.test` (Athens, same interests) → (b) shows "Alex" linking to `https://github.com/alex`.
8. As Alex, expand lower-scored events and Dismiss (e) → it disappears from the feed and appears under the Dismissed filter. Restore brings it back; Remove / Clear all moves dismissed events to `hidden` so they stay gone from both Dismissed and For you.
9. Settings: set digest to Weekly → "Send digest now" → `/__test/outbox` has 1 email to `alex@example.test` containing (a) and (b) and not (c) or (e).

## How we'll verify

- `npm run check` (typecheck + lint, zero warnings, Vitest incl. ported adapter fixture tests, extraction validation, scoring validation, Store contract tests on MemoryStore, build) and `npm run e2e` (the Playwright test above) pass on every change.
- `npm run smoke:live` against the real Supabase project (manual, before the demo).
- UI: frontend-workflow verify loop, with screenshots at 390×844 and 1440×900.
- Demo rehearsal Monday morning on a real phone: install the PWA, sign up with Google, see the scored feed, add by link, Send digest now.
