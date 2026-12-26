<div align="center">

# Lineup

**The tech events worth showing up for.**

Lineup scouts hackathons, fellowships and meetups every morning, scores each one 0 to 10 for you, and tells you why. Built for students and builders in tech: AI, software, startups, design, data, hardware and research.

[**Open Lineup → www.meetlineup.app**](https://www.meetlineup.app)

![React](https://img.shields.io/badge/React_19-0b0b0e?logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-0b0b0e?logo=typescript&logoColor=3178C6)
![Vite](https://img.shields.io/badge/Vite_8-0b0b0e?logo=vite&logoColor=646CFF)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_4-0b0b0e?logo=tailwindcss&logoColor=06B6D4)
![Supabase](https://img.shields.io/badge/Supabase-0b0b0e?logo=supabase&logoColor=3FCF8E)
![Vercel](https://img.shields.io/badge/Vercel-0b0b0e?logo=vercel&logoColor=white)
![Claude](https://img.shields.io/badge/Claude_Haiku-f64f1b?logo=anthropic&logoColor=white)
![PWA](https://img.shields.io/badge/PWA-installable-f64f1b?logo=pwa&logoColor=white)

</div>

<p align="center">
  <img src="docs/screenshots/landing-desktop.png" alt="Lineup landing page: a dark hero with a field of particles and sample events scored 9, 8, 6, 5 and 2" width="100%">
</p>

## What it does

Lineup is an installable web app for students, builders, founders and engineers who want a few strong events, not a firehose.

- **Scout once, for everyone.** Every morning a scheduled job pulls tech opportunities from curated sources (Devpost, MLH, HackTrack, Luma, RSS/iCal feeds and local pages). It filters them by rules, then has Claude extract verified facts once per event page, with evidence quotes.
- **Score per person.** Each event gets a 0–10 score for _you_, built from four rubric parts: your topic fit, the event's payoff and hands-on depth (judged once at extraction), and getting there. A one-line "Why it fits you" explains the number. Anything the page doesn't confirm is marked unverified, never guessed.
- **Act on it.** Save / Going / Dismiss, add to Google Calendar or `.ics`, paste any event link to add it, and get a digest email of new 8+ matches.

## Screenshots

<table>
  <tr>
    <td width="30%" valign="top"><img src="docs/screenshots/feed-mobile.png" alt="Lineup feed on a phone: a robotics competition in Athens scored 9, with its reason, dates and prize"></td>
    <td width="70%" valign="top"><img src="docs/screenshots/feed-desktop.png" alt="Lineup feed on a laptop: three event cards scored 9, 9 and 6, with filters above them"></td>
  </tr>
  <tr>
    <td align="center"><sub>Phone, 390×844</sub></td>
    <td align="center"><sub>Laptop, 1440×900</sub></td>
  </tr>
</table>

<details>
<summary>Landing page on a phone</summary>
<p align="center"><img src="docs/screenshots/landing-mobile.png" alt="Lineup landing page on a phone: the headline, the particle field and the first sample events" width="320"></p>
</details>

## Key features

- **Personal 0–10 scores** with a "Why this score?" breakdown, plus hard eligibility gates (age, student status) and a "worth the flight?" cap for abroad events without travel support.
- **30-second onboarding:** city, formats (nearby / online / travel), interests, goals, and the opportunity types you care about.
- **Add by link:** paste a URL and watch it go Fetching → Reading → Scoring. The event stays private to you.
- **Watched sources:** follow up to 3 of your own pages, RSS feeds or calendars. They're polled on the daily run.
- **Filters:** 8+ only, Closing soon (deadline within 14 days), type and format, Saved / Going / Dismissed.
- **Calendar and deadlines:** one-tap Google Calendar links and `.ics` downloads for the event and its application deadline.
- **Ask AI:** opens the event in ChatGPT or Claude with non-identifying profile context, at zero API cost.
- **Who's Going (opt-in):** see which other members marked Going, with their chosen link.
- **Email digests:** daily or weekly via Resend, with one-click unsubscribe (RFC 8058).
- **Installable PWA:** works from the home screen, and the last lineup opens offline.
- **Cost-capped AI:** per-run, per-user and monthly LLM budgets. Every paid call reserves its worst case first.

## Architecture

```mermaid
flowchart LR
  subgraph Daily["GitHub Actions cron (daily)"]
    S["Sources<br/>Devpost · MLH · Luma · feeds"] --> F["Rule filter<br/>free"]
    F --> X["Extract once per URL<br/>Claude Haiku + evidence"]
    X --> DB[("Supabase Postgres<br/>RLS")]
    DB --> SC["Score new events<br/>per user"]
    SC --> D["Digests<br/>Resend"]
  end
  U["PWA<br/>React + Vite"] -- "auth only" --> A["Supabase Auth"]
  U -- "/api/*" --> R["One Vercel function<br/>api/[...route].ts → router"]
  R --> DB
  R -- "POST /api/score<br/>add-by-link" --> L["Claude Haiku"]
```

- **One API function.** `api/[...route].ts` hands every `/api/*` request to a framework-free Web `Request → Response` router in `server/api/`. Vite mounts the same router as middleware in dev and E2E, so there's no `vercel dev`.
- **Ingestion is global, scoring is per user.** Facts are extracted once per URL and cached. Scoring reads only a compact event card (~120 tokens), never the page. Scores are cached per profile hash, so editing your profile and reverting it costs nothing.
- **Fast first feed.** `PUT /me` never calls the LLM. The feed shows skeletons while `POST /api/score` scores your top 50 candidates in parallel batches. The cron scores the rest overnight.
- **Data access through a `Store` interface**: `SupabaseStore` in production (user queries run with the user's JWT so RLS applies) and `MemoryStore` for tests and offline dev.
- **Every external call sits behind an interface with a replay fake.** That covers sources, Anthropic, Firecrawl, Resend, Supabase and auth.

```
api/            Vercel catch-all entry
server/
  api/          router + handlers (shared by Vercel and Vite)
  pipeline/     sources, normalize, filter, fetch (SSRF-guarded), extract
  scoring/      per-user scoring and rubric
  digest/       digest selection + mailer
  store/        Store interface, SupabaseStore, MemoryStore
  cli/          scout + fixture seeding
src/            React PWA (pages, components, lib)
supabase/       migrations + auth config
fixtures/       recorded pages and LLM responses for replay mode
e2e/            Playwright specs
docs/SPEC.md    full product + technical spec
```

The full design, data model and API live in [`docs/SPEC.md`](docs/SPEC.md).

## Tech stack

| Layer       | Choice                                                                                                                          |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Front end   | React 19, TypeScript (strict), Vite 8, Tailwind CSS 4, GSAP (landing motion), `vite-plugin-pwa`                                 |
| API         | One Vercel serverless function, framework-free router                                                                           |
| Data + auth | Supabase Postgres with row-level security, Supabase Auth (Google + email/password)                                              |
| AI          | Claude Haiku 5.5 with structured outputs for extraction and scoring. Sonnet 5.5 is an escalation for weak critical fields only. |
| Fetching    | Plain HTTP first, Firecrawl fallback for blocked pages (capped)                                                                 |
| Email       | Resend over REST                                                                                                                |
| Jobs        | GitHub Actions cron: scout → score → digests                                                                                    |
| Tests       | Vitest (unit, fixture-based), Playwright (E2E, offline)                                                                         |

## Local setup

Requires **Node 24+**.

```bash
npm install
```

```bash
cp .env.example .env
```

Fill in `.env` for live mode: Supabase URL and keys, `ANTHROPIC_API_KEY`, and optionally Firecrawl and Resend. **You don't need any keys to run the app offline or to run the tests.**

```bash
npm run dev
```

The app and API run together at http://localhost:5173.

### Replay (offline) mode

`LINEUP_MODE=replay` swaps every external service for a deterministic fake. It uses an in-memory store seeded from `fixtures/`, recorded pages, and recorded Claude responses. Nothing calls the network or a paid API.

```bash
LINEUP_MODE=replay npm run dev
```

In replay mode, sign up with any valid email and a password of 8+ characters, then open the confirmation link listed at `/api/__test/auth/mail` (accounts live in memory and reset when the dev server restarts). Replay-only test endpoints live under `/api/__test/` and return 404 in live mode.

### Commands

| Command                          | What it does                                                 |
| -------------------------------- | ------------------------------------------------------------ |
| `npm run dev`                    | Dev server + API at http://localhost:5173                    |
| `npm run check:fast`             | Type-check + lint                                            |
| `npm run check`                  | Type-check, lint, unit tests and production build            |
| `npm test`                       | Unit tests (Vitest)                                          |
| `npm run e2e`                    | Playwright E2E in replay mode (port 5199, fully offline)     |
| `npm run scout`                  | Run the ingestion pipeline (live; needs `.env`)              |
| `npm run scout:replay`           | Run the pipeline against recorded fixtures                   |
| `npm run scout -- --reextract N` | Re-extract up to N ready events after a prompt/schema change |
| `npm run smoke:live`             | Smoke-test the real Supabase store (needs `.env`)            |
| `npm run db:types`               | Regenerate Supabase types                                    |

Database migrations live in `supabase/migrations/` and are applied with the Supabase CLI (`supabase db push`).

## Testing

```bash
npm run check
```

```bash
npx playwright install chromium
```

```bash
npm run e2e
```

- **Unit tests** run the ported pipeline against recorded source fixtures. They cover parsing, dates (including Greek ordinals), extraction validation, scoring rules, the SSRF guard, digests and the router.
- **E2E** follows the full journey in replay mode on a 390×844 viewport: landing, sign-up, onboarding, the scored feed, filters, calendar export, add-by-link, Who's Going, dismiss/restore, and the digest.
- Stop any running `npm run dev` before `npm run e2e`. Vite allows one dev server per project.

## Origins

Lineup started as [Hackscout](https://github.com/fanispapaspyrou/hackscout), a Telegram agent I built for myself: it scouted hackathons daily, extracted dates and deadlines with Claude under a $1/month cost cap, and tracked my applications through buttons and deadline reminders. Once it worked for me, I rebuilt it for everyone: one shared scout, a score per person, and a web app instead of a bot. Hackscout is now archived; its pipeline lives on here.

## License

No license has been granted yet. The source is public to read, but all rights are reserved.
