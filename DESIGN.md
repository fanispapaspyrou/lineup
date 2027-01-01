---
name: Lineup
description: Tech opportunities scouted once for everyone and scored 0 to 10 for you. A dark field of particles is sifted into scores; the app itself is white, quiet and all facts.
colors:
  ground: "#ffffff"
  surface: "#ffffff"
  surface-2: "#f5f5f7"
  fg: "#111114"
  fg-soft: "#35353c"
  dim: "#60606a"
  rule: "#e5e5ea"
  night: "#0b0b0e"
  accent: "#f64f1b"
  danger: "#b0122f"
typography:
  display:
    fontFamily: "Manrope, ui-sans-serif, system-ui, sans-serif"
    fontWeight: 600
    letterSpacing: "-0.04em"
  body:
    fontFamily: "Manrope, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
rounded:
  control: "12px"
  card: "20px"
spacing:
  gutter-phone: "16px"
  gutter-tablet: "24px"
  gutter-desktop: "32px"
  page-max: "70rem"
---

# Design System: Lineup

## The sift

`SiftField` draws the plane on a canvas (`src/lib/sift.ts`, no library). It fills the nearest
`data-field` panel, which must be `.on-ink`, positioned and `isolate`. Inside that panel:

- `data-ground` marks the box the plane lies in (default: the lower 58%).
- `data-quiet` marks words; particles behind them stay faint.
- `field.fill(root)` scans once and fills every lit score dot inside `root`, one particle each.
- `every` scans on its own, for panels without scores.

`SiftToggle` pauses and plays it, in the corner of every panel where it would otherwise never stop
(WCAG 2.2.2). One choice holds for every field in the tab.

It stops when off screen. Under reduced motion it is one still frame and scans do nothing. It never
hides a dot it has no particle for.

## Components

- **Score** (`ScoreMark`): the number over ten dots, `md` in rows and `lg` on cards. Accent from 8
  up, ink below, a dash while pending.
- **Card** (`EventCard`): score and actions on top, then type and place, title, reason, and the facts
  that decide it: deadline, dates, prize or length. Only the top three in For you, all the same size.
- **Row** (`EventRow`): the same parts on one line, everywhere else.
- **Facts** (`src/lib/facts.ts`): nothing is guessed. A missing, unverified or ambiguous fact (two
  amounts, "up to", credits, a day without times) is left out.
- **Score bars** (`ScoreBars`): one question per line, split into the points it can earn.
- **Views** (`FeedFilters`): four words, the one on show underlined. Filters are words too, behind
  one icon button on phones.
- **Details panel** (`EventDetails`): a right drawer, a bottom sheet on phones.
- **Scoring** (`PosterStage`): the field is scanned while candidates are read; when scores land it
  fills the best three, and they fly into their cards.
- **Sample** (`SampleLineup`): the landing hero's lineup, re-scored by interest.
- **Masthead**: wordmark left, links right, no bar behind them.

## Rules

- Take tokens, never raw hex.
- The accent marks what fits you: high scores, particles, the best match's day in the landing's
  sample month. It is 3.4:1 on white: large figures, never text.
- The whole card or row opens the details.
- Colour never carries a fact alone.
- Every control is at least 44px tall on touch screens; focus is a 2px outline in the text colour.
- Don't put a word in a pill with a dot, or a small label above a heading.
- Don't end a reason mid-word: `finishReason` (`src/shared/reason.ts`) cuts at a clause.
