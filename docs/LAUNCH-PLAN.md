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

## M10 — Launch check

| Task              | What                                                                                                                              | Done when                                                   |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Answer-key re-run | The clean accuracy run still owed since the 10 Dec re-extraction.                                                                 | Results posted on issue #45; no worse than the baseline.    |
| Google sign-in    | Code is merged but dormant: needs `VITE_GOOGLE_CLIENT_ID` and the JavaScript origins set in Vercel and Google Cloud (owner only). | Google sign-in works on www.meetlineup.app on a real phone. |
| Rehearsal         | M6's real-phone run again with everything above: sign-up, onboarding, scoring poster, profile change, add-by-link, digest.        | All pass on a phone; test accounts deleted afterwards.      |

**How we'll verify:** the answer-key report, `npm run smoke:live`, and the phone run recorded on issue #45.

## Order

M7 → M8 (then a scout run) → M9 → M10. M9's date fix can move first if past events show up for testers.
