<p align="center">
  <img src="public/favicon.svg" alt="Lineup's logo: a field of nine dots on near-black, one of them lit orange" height="104">
</p>

<h1 align="center">Lineup</h1>

<p align="center"><b>The tech events worth showing up for, and why they fit you.</b> · <a href="https://www.meetlineup.app"><b>meetlineup.app</b></a> · <a href="https://www.meetlineup.app/how-scoring-works">How scoring works</a></p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-0b0b0e" alt="MIT license"></a>
  <img src="https://img.shields.io/badge/node-24%2B-0b0b0e" alt="Node 24 or newer">
  <img src="https://img.shields.io/badge/TypeScript-strict-0b0b0e" alt="Strict TypeScript">
  <a href="#try-it"><img src="https://img.shields.io/badge/runs_offline-no_keys_needed-f64f1b" alt="Runs offline with no keys"></a>
</p>

<p align="center">
  <a href="https://www.meetlineup.app"><img src="docs/screenshots/landing-desktop.png" alt="Lineup landing page: the headline The tech events worth showing up for over a dark field of particles, beside sample events scored 9, 8, 6, 5 and 2" width="100%"></a>
</p>

## Found it the day after it closed?

Hackathons, fellowships, summer schools and meetups are spread over dozens of calendars, university pages and mailing lists. You hear about the good ones late, and the rest is noise.

Lineup scouts every morning, checking each source daily or weekly. It pulls the facts out of each page and scores every event **0 to 10 for you**, with one line on why it fits. Save it, mark it Going, or put the deadline in your calendar.

**Facts need evidence.** A date, a prize or an age limit has to be backed by a quote from the event's page or its source listing, and code checks that quote. What can't be confirmed is marked unverified or left out. It is never guessed.

[Try it](#try-it) · [The score](#the-score) · [Features](#what-you-can-do) · [How it works](#how-it-works) · [Results](#measured-results) · [Privacy and limits](#privacy-and-limits) · [Run your own](#run-your-own) · [Contributing](#contributing)

<table>
  <tr>
    <td width="26%" valign="top"><img src="docs/screenshots/feed-mobile.png" alt="Lineup feed on a phone: a robotics competition in Athens scored 9, with its reason, dates and prize"></td>
    <td width="74%" valign="top"><img src="docs/screenshots/feed-desktop.png" alt="Lineup feed on a laptop: three event cards scored 9, 9 and 6, with filters above them"></td>
  </tr>
  <tr>
    <td align="center">On a phone</td>
    <td align="center">Your lineup (<code>/app</code>), with sample events</td>
  </tr>
</table>

## Try it

**Live:** open [meetlineup.app](https://www.meetlineup.app), sign up and answer a few questions. Your first scores arrive in seconds.

**On your machine, with no keys and no network calls:** you need Node 24 or newer.

```sh
git clone https://github.com/fanispapaspyrou/lineup.git
cd lineup
npm ci
LINEUP_MODE=replay npm run dev
```

1. Open [localhost:5173](http://localhost:5173) and sign up with any email, such as `alex@example.test`, and a password of 8 or more characters.
2. No email is really sent. Open [the test mailbox](http://localhost:5173/api/__test/auth/mail) and follow the `link` inside.
3. Set up the profile the sample scores were recorded for: city **Athens**, formats **In person nearby** and **Online** (not Willing to travel), interests **ai** and **robotics**, goal `Win a robotics competition this year`. Leave age and stage empty.
4. You get the feed in the screenshots. Open the 9 to see how it adds up.

Replay mode swaps every outside service for a recorded fake. With a different profile the app still works, but events without a recorded answer show no AI score.

## The score

<p align="center">
  <img src="docs/screenshots/score.svg" alt="How a score of 9 adds up: topic fit 3 of 3, payoff 2 of 3, hands-on 2 of 2, getting there 2 of 2" width="100%">
</p>

The AI never picks the final number. It judges the parts, then **code adds them up and applies the limits**:

| Part          | Points | Decided by                                          |
| ------------- | -----: | --------------------------------------------------- |
| Topic fit     |    0–3 | Claude, per person, from your interests and goals   |
| Payoff        |    0–3 | Claude, once per event, with quoted evidence        |
| Hands-on      |    0–2 | Claude, once per event, with quoted evidence        |
| Getting there |    0–2 | Code, from place, cost, travel support and deadline |

- **Off topic stays low.** No topic fit caps the score at 2, and a weak fit caps it at 5, however big the prize.
- **Is it worth the flight?** An ordinary event abroad with no travel support is capped at 5.
- **Easy isn't the same as good.** An online event with little to win is capped at 3 or 5.
- **Not eligible means 0.** If you share your age or stage, events with clear limits you don't meet are dropped before any scoring call.

The rules live in [`server/scoring`](server/scoring), and the full rubric is in the [spec](docs/SPEC.md#per-user-scoring).

## What you can do

- **Decide quickly.** Your best three matches come first. Filter by type, place, 8+ only or closing soon.
- **Add any event.** Paste a link and Lineup reads and scores it for you.
- **Follow your own sources.** Watch up to three pages, RSS feeds or calendars.
- **Never miss a deadline.** Add the event or its deadline to Google Calendar, or download an `.ics` file.
- **Get only the strong ones by email.** A daily or weekly digest of new 8+ matches, plus saved events about to close, with one-click unsubscribe.
- **See who's going.** Opt in to share your name and link on events you plan to attend. It's off by default.
- **Install it.** It's a web app that lives on your home screen and opens your last lineup offline.

## How it works

```mermaid
flowchart LR
  S["66 sources"] --> F["Rule filter<br/>free"]
  F --> X["Read once per page<br/>Claude + quotes"]
  X --> V["Check quotes<br/>in code"]
  V --> DB[("Postgres")]
  DB --> P["Score per person"]
  P --> A["Your lineup"]
  P --> D["Email digest"]
```

| Stage   | What happens                                                                                                    | Implementation                                                                                                        |
| ------- | --------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Scout   | A scheduled job reads Devpost, MLH, Luma, CTFtime, university pages, meetup calendars and curated lists.        | [Sources](config/sources.yaml), [adapters](server/pipeline/sources)                                                   |
| Filter  | Free rules drop events that are off topic, over or too far ahead, before anything is paid for.                  | [Filter](server/pipeline/filter.ts)                                                                                   |
| Read    | Claude extracts the facts once per page for everyone, with a quote for each.                                    | [Extraction](server/pipeline/extract.ts)                                                                              |
| Check   | Code confirms that each quote is on the page and really states the value, in several languages including Greek. | [Dates](server/pipeline/dates.ts), [eligibility](server/pipeline/eligibility.ts), [prizes](server/pipeline/prizes.ts) |
| Score   | A short event card is scored against your profile. The page itself is never sent again.                         | [Scoring](server/scoring/score-user.ts), [prompt](server/scoring/prompt.ts)                                           |
| Deliver | One API function serves the app, and the job sends the digests.                                                 | [Router](server/api/router.ts), [digest](server/digest/digest.ts)                                                     |

**The model.** Lineup reads and scores with **Claude Haiku 5.5** and structured outputs. Claude Sonnet 5.5 gets a second look only when a key fact such as a date or deadline is weak, at most 10 times per run.

**Why it stays cheap.** Pages are read once and shared by everyone. Scores are cached per profile, so undoing an edit costs nothing. Every paid call in the app and the daily job reserves its worst-case cost against a monthly budget first, so parallel calls can't overshoot it.

**Built with** React 19, TypeScript, Vite 8, Tailwind CSS 4, GSAP, Supabase (Postgres and auth), Vercel, Resend, Firecrawl and GitHub Actions. The full design is in [docs/SPEC.md](docs/SPEC.md).

## Measured results

| Measure                                          |             Result | Source                                           |
| ------------------------------------------------ | -----------------: | ------------------------------------------------ |
| Answer key checks passed, on 34 recorded pages   | **180–183 of 183** | `npm run answer-key`, repeated runs, 22 Dec 2026 |
| Events ready to score, from 700 found in 28 days |            **573** | `npm run sources`, 30 Dec 2026                   |
| Cost of reading those pages                      |          **$6.99** | `npm run sources`, 30 Dec 2026                   |
| Unit and integration tests                       |            **683** | `npm test`                                       |
| Browser tests, fully offline                     |             **39** | `npm run e2e`                                    |

These are results on a specific set, not an accuracy guarantee. The answer key is **not blind**: fixes were made after seeing the same pages. Its [labels](fixtures/answer-key/labels.json) were drafted by Claude, audited by a second model and reviewed by the owner. The reading cost leaves out scoring.

## Privacy and limits

- **Lineup is early.** It has had a small group of test users. Athens is the only city with full local coverage; other Greek cities are in beta, and elsewhere you get online and international events.
- **What the AI sees.** Claude receives your age and education stage if you gave them, your city, formats, interests and goals, plus the title, type and tags of a few events you saved, plan to attend, dismissed or removed. It never receives your name or email.
- **Your data stays yours.** Postgres row-level security keeps each user's profile, scores and saved events private to them. See the [privacy policy](https://www.meetlineup.app/privacy).
- **Analytics are opt-in.** Nothing goes to PostHog unless a visitor agrees. What is sent is in the [tracking plan](docs/analytics-tracking-plan.md).
- **Links are untrusted.** The fetcher refuses private addresses and checks every redirect again ([safe-http.ts](server/pipeline/safe-http.ts)).
- **It can still be wrong.** Pages change and models misread. Check the event's own page before you book travel or rely on a deadline.

## Run your own

You need a [Supabase](https://supabase.com) project, the [Supabase CLI](https://supabase.com/docs/guides/local-development/cli/getting-started) and an [Anthropic API key](https://platform.claude.com). Firecrawl and Resend are optional. Reading and scoring events costs money.

**1. Fill in the settings.** Run `npm ci` and `cp .env.example .env`, then edit `.env`:

| Variable                                                         | Needed    | What it does                                                                 |
| ---------------------------------------------------------------- | --------- | ---------------------------------------------------------------------------- |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`                    | Yes       | Sign-in and user data                                                        |
| `SUPABASE_SERVICE_ROLE_KEY`                                      | Yes       | Scouting, scoring and digests. Server only; never expose it.                 |
| `ANTHROPIC_API_KEY`                                              | Yes       | Reading and scoring events                                                   |
| `LLM_MONTHLY_BUDGET_USD`                                         | No        | Monthly limit on AI spending                                                 |
| `FIRECRAWL_API_KEY`                                              | No        | Reads pages that block plain requests                                        |
| `RESEND_API_KEY`, `RESEND_FROM`, `UNSUBSCRIBE_SECRET`, `APP_URL` | For email | Digests and their unsubscribe links. The secret needs 16 or more characters. |
| `MAIL_MODE`, `OWNER_EMAIL`                                       | For email | `owner-only` sends mail to you alone until you switch to `all`               |
| `VITE_GOOGLE_CLIENT_ID`                                          | No        | Google's own sign-in button                                                  |
| `VITE_POSTHOG_KEY`, `VITE_POSTHOG_HOST`                          | No        | Opt-in analytics. The host is `/ingest/eu` or `/ingest/us`.                  |

**2. Set up sign-in.** In the Supabase dashboard, set the site URL to `http://localhost:5173` and allow `http://localhost:5173/**` as a redirect. Supabase's built-in email sends only a couple of messages an hour, so add your own SMTP before inviting people. Google sign-in needs its provider turned on. Don't run `supabase config push` unedited: [`supabase/config.jsonc`](supabase/config.jsonc) holds the settings for meetlineup.app.

**3. Create the database and find events.**

```sh
supabase link --project-ref <your-project>
supabase db push      # creates the tables and access rules
npm run scout         # finds and reads events (paid)
npm run dev           # http://localhost:5173
```

**4. Deploy.** Import the repository into Vercel with the same variables. The [daily job](.github/workflows/scout.yml) runs on GitHub Actions. Give it the keys as repository **secrets**, with the project URL named `SUPABASE_URL`, and set `LLM_MONTHLY_BUDGET_USD` and `MAIL_MODE` as repository **variables**.

**5. Make it yours.** Run `git grep meetlineup.app` and replace the domain, including in the daily job and the email templates. To cover your own city, edit [`config/sources.yaml`](config/sources.yaml) and [`src/shared/cities.ts`](src/shared/cities.ts).

## Verify the build

```sh
npm run check                     # types, lint, unit tests and production build
npx playwright install chromium   # once
npm run e2e                       # browser tests in replay mode; stop npm run dev first
npm run scout:replay              # the scouting pipeline on recorded pages
```

None of these need keys or make paid calls. `npm run answer-key` does: it grades live Claude output for about $0.30 a run.

## Repository map

| Directory              | Contents                                                                 |
| ---------------------- | ------------------------------------------------------------------------ |
| [src/](src/)           | React app: pages, components and code shared with the server             |
| [server/](server/)     | API, scouting pipeline, scoring, digests, storage and command-line tools |
| [api/](api/)           | The single Vercel function, which hands requests to `server/api`         |
| [supabase/](supabase/) | Database migrations, access rules and auth settings                      |
| [config/](config/)     | Event sources, topic keywords and limits                                 |
| [fixtures/](fixtures/) | Recorded pages and AI answers for offline runs, and the answer key       |
| [e2e/](e2e/)           | Playwright browser tests                                                 |
| [docs/](docs/)         | Full spec, plans and analytics notes                                     |

## Contributing

Bug reports, new event sources and fixes are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md), then [open an issue](https://github.com/fanispapaspyrou/lineup/issues/new/choose). Knowing a good local calendar that Lineup misses is one of the most useful things you can bring.

## Credits

Built by [Fanis Papaspyrou](https://github.com/fanispapaspyrou), with contributions from [Nikolas Sapalidis](https://github.com/nikolas-sapa). It grew out of [Hackscout](https://github.com/fanispapaspyrou/hackscout), a Telegram agent that scouted hackathons for one person. The typeface is [Manrope](https://fonts.google.com/specimen/Manrope), under the [SIL Open Font License](public/fonts/OFL.txt).

## License

MIT. See [LICENSE](LICENSE). It covers this project's own code and docs. The recorded event pages in `fixtures/` belong to their publishers and are here only for testing, and dependencies keep their own licenses.
