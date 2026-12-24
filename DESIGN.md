---
name: Lineup
description: Tech opportunities scouted once for everyone and scored 0 to 10 for you. A white, quiet interface where every event brings its own cover.
colors:
  ground: "#ffffff"
  surface: "#ffffff"
  surface-2: "#f5f5f7"
  fg: "#111114"
  fg-soft: "#35353c"
  dim: "#60606a"
  rule: "#e5e5ea"
  accent: "#e8306a"
  accent-text: "#c0144f"
  danger: "#b3261e"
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

## The cover

`EventCover` draws one scene per type (`SCENES`) and puts the event's own facts in it from
`coverFacts(event)`: place, first day, deadline, prize, length. Nothing is guessed: a missing,
unverified or ambiguous fact (two amounts, "up to", credits, a day without times) is left out, or
replaced by a plain word ("Guest", "Apply"). `CoverSign` is the
small version: the type's colour and its sign. Colours are in `src/shared/cover-colors.ts`, each dark
enough for white text (tested). To add a type: a colour pair, a scene, a sign. Covers are decoration:
hidden from screen readers, with the words always beside them.

## Components

- **Deck** (`CoverDeck`): covers in an arc, two each side of the front one. Change `front` or the
  scores and they walk to their places.
- **Card** (`EventCard`): cover with the score badge, type and place, title, reason, date, actions.
  Only the top three in For you, all the same size.
- **Row** (`EventRow`): the same parts beside a small cover, everywhere else.
- **Score badge** (`ScoreBadge`): a white tile in the cover's corner; a dash while pending.
- **Score bars** (`ScoreBars`): one question per line, split into the points it can earn.
- **Views** (`FeedFilters`): four words, the one on show underlined. Filters are words too, behind
  one icon button on phones.
- **Details panel** (`EventDetails`): a right drawer, a bottom sheet on phones.
- **Scoring** (`PosterStage`): the deck turns through the candidates; when scores land the best match
  comes forward and every cover flies into its card.
- **Sample** (`SampleLineup`): the landing hero, the deck re-scored by interest.
- **Masthead**: wordmark left, links right, no bar behind them.

## Rules

- Take tokens, never raw hex (`cover-colors.ts` and the drawings are the one exception).
- The whole card or row opens the details.
- Colour never carries a fact alone.
- Every control is at least 44px tall on touch screens; focus is a 2px rose outline.
- Don't put a word in a pill with a dot, or a small label above a heading.
- Don't end a reason mid-word: `finishReason` (`src/shared/reason.ts`) cuts at a clause.
