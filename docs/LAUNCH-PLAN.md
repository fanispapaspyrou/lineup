# Launch plan

What's left before Lineup is ready for real users, after M0–M6 in [SPEC.md](SPEC.md#milestones).
Written 11 Dec 2026. Each task gets its own branch and PR; each merge needs an explicit OK.

## Done since M6 (for context)

- Scoring poster on first scoring (#65), split-flap board before it (#64), loading states (#63).
- Pre-ranker past the cap of 7, so adding Online no longer hides nearby 8/10s (#66).
- Every city except Athens marked beta (#67).
- CTFtime source (#61), hybrid events (#58), fit and part-time caps (#59, #62), Google sign-in code (#57).

## M7 — Quick wins

Built 11 Dec: the note in #69, duplicate merging in this branch's PR. Done once both are merged, the migration is pushed and a scout run has merged the live pairs.

| Task                                | What                                                                                                                                                                                                                        | Done when                                                                                              |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Duplicate events                    | Merge listings of the same event from two sources: same start date and the same name once the year is removed (MLH vs Devpost today, about 6 of 311 events). No fuzzy matching: it paired "LA Hacks" with "Firebird Hacks". | Each pair shows once; the kept copy is the one with more details.                                      |
| Clearer note after a profile change | "Your top 50 are scored; N more are checked tonight, so a few may appear tomorrow." Replaces the easy-to-miss "· N more checked overnight".                                                                                 | Shown after a profile change while unscored candidates remain; gone once the nightly pass scores them. |

**How we'll verify:** unit tests for the duplicate rule (including the LA Hacks / Firebird Hacks non-match), a read-only query on live data showing no remaining same-date same-name pairs, an e2e check of the note, and a screenshot at 390 px.

## M8 — Athens sources

| Source                   | How                                                                                         | Expected                        |
| ------------------------ | ------------------------------------------------------------------------------------------- | ------------------------------- |
| Athens Tech Circle       | Public Luma calendar feed (tested: 8 events)                                                | Founder and startup events      |
| Found.ation              | RSS feed, weekly, keeping only tech posts                                                   | AI Academy workshops, meetups   |
| TechMinistry communities | Each community's own Meetup calendar feed (Athens and Thessaloniki), not the directory page | Developer, DevOps, data meetups |

Built 11 Dec (this branch's PR): Athens Tech Circle, and 12 TechMinistry groups (4 in Athens, 8 in Thessaloniki) found through the portal's community list (meetups.techministry.eu). **Found.ation is skipped**: its feed is company news and client pages, and its AI Academy is three paid, undated online prompting courses (€95–130), so reading it would cost money and find no events. Also left out: TechMinistry groups whose Meetup page couldn't be found (Athens Cloud Computing, Data Cloud and AI in Athens, LeadDev Athens, PyData Piraeus, Thessaloniki WordPress), groups not on Meetup (GDG Athens, CityJS Athens), and Open Coffee Athens (its titles, like "Open Coffee Athens #131", never pass the tech filter). Five TechMinistry groups were already sources. Most Meetup feeds list only upcoming events, and on 11 Dec most had none scheduled; an empty feed costs nothing. The include list gained Java, Ruby, ReactJS, UX and "NET Meetup" so those groups' events aren't filtered out. Answer-key pages for these sources (issue #45, checklist item 5) wait for M10's answer-key run, once the sources have upcoming events.

Skipped for now, with reasons in the 11 Dec notes: Eventbrite and Meetup search (terms forbid scraping), linq and Workable (job boards), UniPi and EGG (no working events page), ACE and HUA (too few events; maybe later).

Cost: about $0.20–0.50 a month to read new events; no Firecrawl pages.

**How we'll verify:** `npm run sources` lists the new sources; a live scout run adds events from each; a read-only count of upcoming in-person Athens events before and after (8 on 11 Dec).

## M9 — Data quality

| Task                           | What                                                                        | Done when                                                                           |
| ------------------------------ | --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Year-less dates                | Pages that say "12 March" with no year can make a past event look upcoming. | No past events in any feed; tests for year-less dates around the new year.          |
| Running clubs and kids' events | Non-tech and children's events slipping past the filters.                   | None in a review of live Athens and online events.                                  |
| Generous scoring               | Spot-check average events getting 7–8 once M8's sources are in.             | Findings written up on issue #45; a scoring change only if the answer key backs it. |

**How we'll verify:** unit tests for each filter or date rule, then a read-only sweep of live events.

Built 11 Dec (this branch's PR). What the live review found and what changed:

- **Year-less dates.** A date without a year now takes its year from the page first: a weekday beside it, the event's own dates (a deadline is on or before the last day, an end after the start), when the page was published or updated (text labels, JSON-LD and meta tags), a year in the title or URL, then a year the page names. Only without any of those does today decide, and a past date is never rolled into next year: it rolls over only for January or February dates at most 75 days ahead. The old rule also trusted a neighbouring year and kept "March 3" open until the coming March. On the answer-key page `aueb-ai-talk` the 2022 talk now closes (its weekday and "last updated 24-10-2022" both say 2022). A read-only comparison of the old and new rules on 112 ready Athens and online events, and on 39 undated ones anywhere, changed nothing, so no live event moves.
- **Running clubs and kids' events.** None were live in Athens or online feeds. The only running club seen (#245 "Founders Running Club :: Athens - 5KM Run", from luma-nearby) passed the free keyword filter and was rejected by the extraction classifier, at the cost of one LLM call. The exclude list now drops running clubs by whole phrases ("running club", "fun run", "5km run"…) before any call. The kids-only robotics session in the answer key wasn't hidden because the age parser needed two-digit ages: "kids aged 6 to 13" (and the Greek "ηλικίας 6 έως 13 ετών") now hides it from anyone older than 13. "Aged 19 and over" is also now read as a lower bound, which unhides VianuCTF (#6943, junior and senior divisions) for adults once its stored ages are refreshed.
- **Generous scoring.** Findings are on issue #45. No scoring change: the answer key has too few average examples to back one.

## M10 — Launch check

| Task              | What                                                                                                                              | Done when                                                   |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Answer-key re-run | The clean accuracy run still owed since the 10 Dec re-extraction.                                                                 | Results posted on issue #45; no worse than the baseline.    |
| Google sign-in    | Code is merged but dormant: needs `VITE_GOOGLE_CLIENT_ID` and the JavaScript origins set in Vercel and Google Cloud (owner only). | Google sign-in works on www.meetlineup.app on a real phone. |
| Rehearsal         | M6's real-phone run again with everything above: sign-up, onboarding, scoring poster, profile change, add-by-link, digest.        | All pass on a phone; test accounts deleted afterwards.      |

**Generous scoring (issue #45), built 11 Dec:** 8 answer-key pages with the owner's target scores (6 small online hackathons, 2 far-away student hackathons) and a third profile, `athens-ai-travel`. Fixes: negligible prizes (certificates, swag, under $100) rate payoff 0; totals across past editions and credit pools no longer raise payoff to 2; online events cap at 3 (payoff 0) or 5 (payoff 1); "prizes TBA" contests keep payoff 1. `npm run scout -- --reextract N --prizes-only` re-reads only events whose payoff these rules can change (57 of 359 on 11 Dec).

**How we'll verify:** the answer-key report, `npm run smoke:live`, and the phone run recorded on issue #45.

## Order

M7 → M8 (then a scout run) → M9 → M10. M9's date fix can move first if past events show up for testers.
