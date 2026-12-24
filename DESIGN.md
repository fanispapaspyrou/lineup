---
name: Lineup
description: Tech opportunities scouted once for everyone and scored 0 to 10 for you, printed as tickets on amber and paper.
colors:
  ground: "#eeeeea"
  surface: "#ffffff"
  surface-2: "#e2e2dc"
  fg: "#161616"
  fg-soft: "#3a3a38"
  dim: "#565652"
  rule: "#cfcfc8"
  accent: "#ffb81c"
  accent-text: "#7a5000"
  danger: "#b3261e"
  line-build: "#d8402f"
  line-learn: "#1f66d1"
  line-fund: "#1c8a4d"
  line-go: "#b3317a"
typography:
  display:
    fontFamily: "Sofia Sans Extra Condensed, Arial Narrow, sans-serif"
    fontWeight: 850
    letterSpacing: "-0.015em"
  body:
    fontFamily: "Sofia Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
rounded:
  control: "0"
  card: "0"
spacing:
  gutter-phone: "16px"
  gutter-tablet: "24px"
  gutter-desktop: "32px"
  page-max: "76rem"
---

# Design System: Lineup

## Overview

**North star: a poster made of tickets.** Flat colour, very large condensed type, and the ticket as
the one object everything is made from. Nothing is outlined, glowing or floating.

## Colour

- **Amber** is a field. It fills the stub of an 8+ ticket, the whole lead ticket when it is an 8+,
  the score square of an 8+ row, and the landing and sign-in pages. It is never text on a light
  ground (1.7:1); use `accent-text` for the rare word that needs it.
- **Ink** is the primary action, the lead ticket's stub, date sheets and notices.
- `.on-ink` and `.on-amber` (`src/index.css`) paint a panel and re-point the tokens inside it, so
  components need no variants. `inkLook` is the main action on amber, `accentLook` elsewhere.
- **Families** come from `lineOf(type)` in `src/lib/lines.ts`: a small bar before the type name.

## Type

Two faces, both variable and both with Greek. `.type-display` sets headlines, event titles and
scores. Extra condensed type needs size: titles start at 1.75rem. Running text is full ink, 16px or
more. `.type-data` only switches on tabular figures; there is no monospace.

## Components

- **Ticket** (`EventCard`): a body and a stub, each cut with half a punch hole (`.ticket-body`,
  `.ticket-stub`). `lead` prints it large; `onAmber` turns an 8+ stub ink. The lead also shows ten
  punches, one per point of the score.
- **Row** (`EventRow`): score square, title and type, reason (from tablet up), date sheet (desktop),
  actions. The whole row opens the details.
- **Tear-off** (`src/lib/tear-off.ts`): dismissing saves at once; a copy of the stub does the falling.
- **Stamp** (`.ticket-stamp`): Saved or Going, on the stub.
- **Filters** (`FeedFilters`): words with an underline when pressed. Phones keep them behind one
  "Filters (n)" button.
- **Details panel** (`EventDetails`): a right drawer, a bottom sheet on phones.
- **Scoring board** (`PosterStage`): an ink panel that bills titles while the first scores arrive.
- **Landing** (`Landing`, `SampleLineup`, `landing-motion.ts`): the samples use the app's own ticket.

## Rules

- Take tokens, never raw hex. Square corners. Shadows only on what floats (menu, dialog, toast).
- Every control is at least 44px tall; focus is a 3px ink outline.
- Don't put a word in a pill, a dot beside a label, or a small label above a heading.
- Don't end a reason mid-word: `finishReason` (`src/shared/reason.ts`) cuts at a clause.
- Reduced motion keeps fades and drops travel, tilt and tears.
