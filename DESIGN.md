---
name: Lineup
description: Tech opportunities scouted once for everyone and scored 0 to 10 for you. White pages, serif headlines, a sunrise.
colors:
  ground: "#ffffff"
  surface: "#ffffff"
  surface-2: "#f6f6f8"
  fg: "#1a1a1e"
  fg-soft: "#3c3c43"
  dim: "#5d5d66"
  rule: "#e6e6ea"
  accent: "#f0531c"
  accent-text: "#c0390b"
  marker: "#ffd07f"
  danger: "#b3261e"
typography:
  display:
    fontFamily: "Noto Serif Display, Iowan Old Style, Georgia, serif"
    fontWeight: 450
    letterSpacing: "-0.022em"
  body:
    fontFamily: "Manrope, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
rounded:
  control: "10px"
  card: "16px"
  pill: "999px"
spacing:
  gutter-phone: "16px"
  gutter-tablet: "24px"
  gutter-desktop: "32px"
  page-max: "70rem"
---

# Design System: Lineup

## Overview

White pages, near-black ink, hairlines and equal cells. A light condensed serif carries headlines and
scores; Manrope carries the rest. The sunrise is the only atmosphere.

## Colour

- **Ember** marks what deserves attention: scores of 8+, deadlines closing soon, links, score bars.
  Text uses `accent-text` (5.4:1 on white); `accent` is for fills only.
- **Ink** is the primary action and the pressed state.
- **Marker** sits behind one phrase per page, always under ink.
- `.sunrise` (hero, sign-in), `.first-light` (app header) and `.dusk` (closing sheet) are the only
  gradients.

## Type

`.type-display` sets headings and scores, up to 5.5rem and only in the landing hero. `.type-turn` is
the second half of a section heading: italic, ember. Event titles are Manrope 600, because a list is
read, not admired. Running text is 16px or more. `.type-data` switches on tabular figures.

## Components

- **Masthead**: a white bar with rounded ends; fixed on the landing (`floating`), in the page elsewhere.
- **Card** (`EventCard`): one of the top three. All three share one size.
- **Row** (`EventRow`): score, title, type, dates, reason, date tile, actions, inside one ruled list.
- **Score bars** (`ScoreBars`): the four questions, split into the points each can earn.
- **Date tile** (`DateTile`): month over day.
- **Views** (`FeedFilters`): a segmented control with a sliding thumb; filters are words with an
  underline when pressed, behind one icon button on phones.
- **Details panel** (`EventDetails`): a right drawer, a bottom sheet on phones.
- **Scoring panel** (`PosterStage`): candidate titles change places while the first scores arrive,
  then each flies into its card.
- **Landing** (`Landing`, `SampleLineup`): the hero window is a working sample of the app.

## Rules

- Take tokens, never raw hex. The whole card or row opens the details.
- Every control is at least 44px tall on touch screens; focus is a 2px ember outline.
- Don't put a word in a pill with a dot, or a small label above a heading.
- Don't end a reason mid-word: `finishReason` (`src/shared/reason.ts`) cuts at a clause.
- Reduced motion keeps fades and drops travel.
