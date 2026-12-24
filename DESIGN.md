---
name: Lineup
description: Tech opportunities scouted once for everyone and scored 0 to 10 for you. Every event is a line that runs as far as it fits.
colors:
  ground: "#f4f6f2"
  surface: "#ffffff"
  surface-2: "#e8ede6"
  fg: "#10261c"
  fg-soft: "#2b4035"
  dim: "#52635a"
  rule: "#ced7cd"
  accent: "#0c6b46"
  hot: "#b01e52"
  danger: "#b3261e"
  part-fit: "#0c6b46"
  part-payoff: "#35a873"
  part-hands: "#8ed3ae"
  part-there: "#ff8fa8"
  field: "#0d3626"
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
  control: "8px"
  card: "12px"
spacing:
  gutter-phone: "16px"
  gutter-tablet: "24px"
  gutter-desktop: "32px"
  page-max: "70rem"
---

# Design System: Lineup

## The line

`ScoreLine` draws a score: a tenth of the width per point, split in the proportions of the four
parts, the number at its tip, a hairline on to ten. A capped score keeps the proportions and stops
where the score does. Never use these four colours for anything that isn't a line or its key.

## Components

- **Row** (`EventRow`): title with type and place, reason, dates, actions, standing on its line.
- **Score bars** (`ScoreBars`): the same four colours, one question per line, split into points.
- **Views** (`FeedFilters`): four words; the one on show stands on a thick line. Filters are words
  with a pink underline when pressed, behind one icon button on phones.
- **Details panel** (`EventDetails`): a right drawer, a bottom sheet on phones.
- **Scoring panel** (`PosterStage`): candidates change places and run a line out as they are read;
  when scores land each line runs to its score and each title flies into its row.
- **Sample** (`SampleLineup`): the landing hero, the app's own rows; press one to see why.
- **Many lines** (`ManyLines`): forty lines sorted by length; decoration, hidden from screen readers.
- **Masthead**: wordmark left, links right, no bar behind them.

## Rules

- Take tokens, never raw hex. The whole row opens the details.
- Colour never carries a fact alone: the number and the labels are always there too.
- Every control is at least 44px tall on touch screens; focus is a 2px green outline.
- Don't put events in cards, a word in a pill with a dot, or a small label above a heading.
- Don't end a reason mid-word: `finishReason` (`src/shared/reason.ts`) cuts at a clause.
