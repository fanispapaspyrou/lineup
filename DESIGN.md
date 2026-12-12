---
name: Lineup
description: Tech opportunities scouted once for everyone and scored 0 to 10 for you, drawn as a night metro map.
colors:
  paper: "#f2eee4"
  ink: "#17181b"
  ink-dim: "#55575d"
  ink-danger: "#b3261e"
  ground: "#0e0f12"
  surface: "#17191e"
  surface-2: "#20232a"
  fg: "#f1efe9"
  fg-soft: "#d8d5ce"
  dim: "#a2a6ae"
  rule: "#2b2f37"
  accent: "#f5b324"
  accent-soft: "rgb(245 179 36 / 0.28)"
  danger: "#ff7a6b"
  line-build: "#f0594a"
  line-learn: "#4f93f2"
  line-fund: "#3fba76"
  line-go: "#ad8ff6"
typography:
  display-3xl:
    fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "4rem"
    fontWeight: 800
    lineHeight: 0.96
    letterSpacing: "-0.025em"
    fontVariation: "'wdth' 118"
  display-2xl:
    fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "3rem"
    fontWeight: 800
    lineHeight: 1
    letterSpacing: "-0.025em"
    fontVariation: "'wdth' 118"
  display-xl:
    fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "2.25rem"
    fontWeight: 800
    lineHeight: 1.02
    letterSpacing: "-0.025em"
    fontVariation: "'wdth' 118"
  display-lg:
    fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.75rem"
    fontWeight: 800
    lineHeight: 1.06
    letterSpacing: "-0.025em"
    fontVariation: "'wdth' 118"
  display-md:
    fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.375rem"
    fontWeight: 800
    lineHeight: 1.12
    letterSpacing: "-0.025em"
    fontVariation: "'wdth' 118"
  title:
    fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.3125rem"
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: "-0.01em"
  body:
    fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
  data:
    fontFamily: "IBM Plex Mono, ui-monospace, SFMono-Regular, Menlo, monospace"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "0em"
    fontFeature: "'tnum' 1"
rounded:
  control: "0.75rem"
  card: "1rem"
  pill: "999px"
spacing:
  gutter-phone: "16px"
  gutter-tablet: "24px"
  gutter-desktop: "32px"
  wall-gap: "20px"
  page-max: "76rem"
  ticket-tooth: "0.75rem"
  ticket-score-box: "4.5rem"
components:
  button-primary:
    backgroundColor: "{colors.fg}"
    textColor: "{colors.ground}"
    rounded: "{rounded.control}"
    padding: "0 24px"
    height: "48px"
  button-primary-hover:
    backgroundColor: "{colors.fg-soft}"
  button-accent:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.ground}"
    rounded: "{rounded.control}"
    padding: "0 32px"
    height: "48px"
  button-ghost:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.fg}"
    rounded: "{rounded.control}"
    padding: "0 24px"
    height: "48px"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.fg}"
    rounded: "{rounded.control}"
    padding: "0 16px"
    height: "48px"
  chip:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.fg}"
    rounded: "{rounded.pill}"
    padding: "0 16px"
    height: "44px"
  chip-pressed:
    backgroundColor: "{colors.fg}"
    textColor: "{colors.ground}"
  ticket:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "0"
  ticket-score-interchange:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.accent}"
    size: "{spacing.ticket-score-box}"
  details-panel:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.fg}"
    rounded: "{rounded.card}"
    width: "30rem"
---

# Design System: Lineup

## Overview

**Creative North Star: "The Night Metro Map"**

Your season is a metro line. Every opportunity is a station on it, sized by how well it fits you, and the best ones are interchanges. The whole product is drawn the way a transit authority draws its network after dark: a near-black ground, off-white type, route strokes in four line colours, station rings, and one amber line that is yours. It refuses the dark-dashboard default (cards, charts and a glowing accent everywhere) as firmly as it refuses decoration: every mark on the map carries a meaning.

The map has a strict legend. Line colour names an opportunity family. Amber names your line: what fits you best, the one action that moves you along, the live "now" marker and the keyboard's focus. State is a mark on the station, never a colour of its own. Type speaks in two registers: Archivo pushed wide and heavy for headlines and numerals, the way station names sit on signage, and IBM Plex Mono for the timetable (dates, counts, axis labels), never for prose.

Data is drawn or printed, not described: the next eight weeks are a route line, the score's four parts are printed line items on a paper ticket, and the landing shows four source lines merging into you. Text is kept to a title, one reason and data.

**Key Characteristics:**

- Dark everywhere: one night ground (#0e0f12) with two lifted surfaces, no light theme.
- One amber signal (#f5b324) for "your line"; four line colours for opportunity families.
- Score is size and amber, never line colour.
- Wide heavy display type for headlines and numerals; mono for data only.
- Tickets are printed paper: thermal stock with zigzag torn edges, dashed printed rules, dotted leaders, a barcode, and a rubber stamp for state.
- One centred page grid shared from masthead to footer.

## Colors

A night palette: near-black ground, warm off-white type, one amber signal and four saturated route colours that stay small (strokes and rings).

### Primary

- **Your-Line Amber** (#f5b324): scores 8 and up (the numeral in a ticket's ink score box, the interchange station fill, the score in route labels), the one primary action per screen (Get started, Create your lineup), the now marker, the route line itself, closing-soon deadlines, the text caret, selection and the focus outline. Text on amber is always Ground.
- **Amber Halo** (rgb(245 179 36 / 0.28)): the input focus ring and soft amber tags in the details panel.

### Secondary: the four lines

- **Build Red** (#f0594a): hackathons and competitions.
- **Learn Blue** (#4f93f2): conferences, meetups, workshops, summer schools, and anything unrecognised.
- **Funding Green** (#3fba76): fellowships and scholarships.
- **Work & Study Violet** (#ad8ff6): internships and Erasmus.

Line colours appear as station rings, route strokes, a short 14×3px stroke before a type name and in the legend, the line-split bar and the landing's source labels. The mapping lives in `src/lib/lines.ts` (`lineOf(type)`); never colour a family by hand.

### Neutral

- **Night Ground** (#0e0f12): page background, text on amber and on light buttons, the gap ring around interchanges.
- **Platform Surface** (#17191e): tickets, inputs, onboarding tiles, the details panel, alternating landing bands.
- **Lit Surface** (#20232a): ticket hover, skeleton sweep.
- **Signage White** (#f1efe9): primary text, the primary button, pressed tiles, the Going fill on a station.
- **Soft White** (#d8d5ce): primary button hover.
- **Timetable Grey** (#a2a6ae): secondary text, axis labels, unpressed nav, the outline of a pending score.
- **Track Rule** (#2b2f37): hairlines, the masthead border, dashed placeholder outlines.
- **Signal Red** (#ff7a6b): errors, invalid fields, Not eligible tags, Remove.

### Named Rules

**The Your-Line Rule.** Amber means "this is on your line" and nothing else: a score of 8+, the one primary action, the now marker, focus. If a screen has two amber buttons, one of them is wrong.

**The Legend Rule.** A line colour names an opportunity family and never a score, a state or a warning. Score is carried by station size and amber; a red ring means Build, not bad.

## Typography

**Display Font:** Archivo (variable, self-hosted `public/fonts/archivo-*.woff2`), with ui-sans-serif, system-ui fallback. Set through `.type-display`: width 118%, weight 800, tracking -0.025em. Wide and heavy like station signage; it carries headlines and every score numeral.

**Body Font:** Archivo at normal width, weight 400 for reading, 600 for labels and buttons, 700 for event titles.

**Data Font:** IBM Plex Mono 400 and 500 (self-hosted `public/fonts/plex-mono-*.woff2`) through `.type-data`: tabular figures, no tracking. The timetable voice: dates, deadlines, counts, axis labels, "Sample" tags.

### Hierarchy

- **Display 3xl** (800, 4rem, 0.96, wide): landing hero and closing headline at desktop, the app's "Your lineup" from sm, the panel score numeral.
- **Display 2xl** (800, 3rem, 1): hero and page titles on phones, auth and onboarding titles, the ticket score numeral.
- **Display xl** (800, 2.25rem, 1.02): landing section headings on phones; (no longer used for the pending score).
- **Display lg** (800, 1.75rem, 1.06): landing station numerals; event title in the panel from sm.
- **Display md** (800, 1.375rem, 1.12): the wordmark, panel section heads, empty and error state heads.
- **Title** (700, 1.3125rem, 1.25, -0.01em): event titles on tickets, clamped to three lines.
- **Body** (400, 1rem, 1.5): reasons, copy, controls.
- **Data** (Plex Mono 400, 1rem, tabular): dates, deadlines, going counts, week labels, line counts.

Score numerals sit on a tight numeral leading (0.86) and roll in through `animate-settle`.

### Named Rules

**The Timetable Rule.** Mono sets data and only data. If a mono string reads as a sentence, it should be Archivo.

## Layout

One page grid for every surface (`pageClass` in `src/components/ui.tsx`): centred, max width 76rem, side padding 16px on phones, 24px from 640px, 32px from 1024px. Masthead, landing sections, the app and the footer share these edges.

- **Landing:** a 12-column split from 1024px: copy on the left 5 columns, the route diagram on the right 7. Sections alternate Night Ground and Platform Surface bands with 64 to 80px of vertical padding.
- **App:** title row, then the eight-week route line across the full grid width, filters, then the ticket wall: 1 column, 2 from 640px, 3 from 1280px, 20px gaps, every ticket in a row the same height (`auto-rows-fr`).
- **Filter rows** stay one line and scroll sideways on phones with a right-edge fade, never wrapping into a wall.
- **Breakpoints:** Tailwind defaults (640, 768, 1024, 1280). The details panel switches from bottom sheet to side drawer at 768px.
- **Rhythm:** Tailwind's 4px scale; 8, 12, 16 and 20px are the working gaps inside components.
- **Targets:** every control is at least 44px tall (`min-h-11`); primary buttons and inputs are 48px.

## Elevation & Depth

Flat by default, layered by tone: Ground, then Surface, then Lit Surface on hover. Shadows exist only for things that float above the page.

**Shadow Vocabulary**

- **Toast** (`0 16px 40px -12px rgb(0 0 0 / 0.7)`): toasts, popover menus, the install dialog.
- **Control** (`0 1px 2px rgb(0 0 0 / 0.4), 0 0 0 1px rgb(241 239 233 / 0.06)`): the pressed segment of the view switcher.
- **Focus** (`0 0 0 3px` Amber Halo): focused inputs.
- **Sheet** (`0 -1px 0 rgb(241 239 233 / 0.08), 0 -16px 48px -12px rgb(0 0 0 / 0.8)`) and its drawer twin: the details panel only, over a `rgb(5 6 8 / 0.66)` backdrop.

The masthead is Ground at 90% with a medium backdrop blur, the one translucent layer.

### Named Rules

**The Lift Rule.** A ticket lifts 3px and brightens to Lit Surface on hover; nothing in the page flow gets a resting shadow.

## Shapes

Three radii: controls 0.75rem (buttons, inputs, menus, segments), cards 1rem (tickets, panel, scoring board) and full pills (stations, strokes, the route line). Route geometry follows metro drafting: strokes at 0, 45 and 90 degrees with round caps, 3px in the app and 4 to 5px on the landing. Stations are rings with a 3px border; interchanges add a Ground gap and a second ring.

The ticket is the signature form: a paper ticket (Paper #f2eee4, Ink #17181b) with square corners and zigzag top and bottom edges cut by a conic-gradient mask (0.75rem teeth). Printed rules are 2px ink dashes at 35% (`.print-rule`); line items join label and value with a dotted leader (`.print-leader`). The rubber stamp (`.ticket-stamp`) is display type in a 3px double border, rotated -9°, multiplied onto the paper.

## Components

### Buttons

Solid, rounded, unambiguous. 48px tall, 0.75rem radius, Archivo 600, 24px side padding (32px for the landing actions). Press scales to 0.97 over 150ms; disabled is 50% opacity with no press.

- **Primary** (Signage White on Ground text, hover Soft White): the default action.
- **Accent** (amber, Ground text, hover 90% amber): reserved for the single action on your line.
- **Ghost** (Surface fill, 1px white-at-20% border, hover border white-at-60%): secondary actions.

### Inputs

48px, Surface fill, 1px white-at-15% border, 16px padding, Timetable Grey placeholder. Hover raises the border to 35%; focus turns it amber with the Amber Halo ring; invalid turns it Signal Red. Labels are Archivo 600 with an optional dim hint on the same baseline.

### Chips and filters

Filters are words, not boxes: no pills and no coloured dots (the user rejects pill-and-dot chips as generic). A filter is a 44px-tall text button, dim when off (hover white). Pressed, it turns white and semibold, and a 3px stroke draws in under it: amber for the "your line" filters (8+ only, Closing soon), the family's line colour for a type, white for a format. Each row is one line that scrolls sideways. The views (For you, Saved, Going, Dismissed) are larger semibold tabs with a white underline stroke on the active one. Onboarding's form chips are tiles with the control radius (0.75rem) and no dots: Surface with a 1px white-at-15% border when off, Signage White fill with Ground text when on.

### Ticket (signature)

`src/components/EventCard.tsx`. A printed paper ticket. The top row holds a 4.5rem score box: an Ink block with an amber numeral for 8+ (amber only ever sits on ink, never on paper), a 3px Ink outline with an Ink numeral for 6–7, and a dashed Ink-dim outline with a dash while the AI score is pending. Next to it: the family stroke, type and place, and the going count. Then the title (bold, 3 lines max), the reason in Ink-dim (2 lines max), a printed rule, the four score parts as mono line items ("Topic fit ····· 3/3"), Dates and Apply by (or Entry) the same way, a "Closes in N days" label printed inverted (Ink block, Paper text), another rule, and the foot: Save / Going / Dismiss (Ink-dim icons; pressed is an Ink block, with an amber icon for Going) and a barcode generated from the event id. Status is stamped over the barcode: Saved, Going, or Void in Ink-danger. Hover lifts the ticket 3px and tilts it -0.4°. Tickets print in: `print` keyframes feed each one out top first in 18 steps, queued 140ms apart; reduced motion fades instead.

### Route line (signature)

`src/components/RouteLine.tsx`. The next eight weeks as one amber line, today at the left with a pulsing amber now marker. Each event is a station on its start date with its ring in the line colour; size follows score (12px under 6, 18px at 6+, 20px for interchanges). An 8+ is an interchange: amber fill with a second ring. Going fills the station white; Saved adds a small white dot at its shoulder; a pending score is a dashed ring. Stations closer than 30px stack above the line on a short branch in the line colour (two deep on wide screens, one on phones) and the overflow counts as "+N" in mono. The best stations get a label (amber score in mono, then title). Under the line: a mono count, a split bar by line colour and the per-line legend.

### Landing route (signature)

`src/components/LandingRoute.tsx`. Four source lines (Build, Learn, Funding, Work & study) drop from their labels and merge into a "You" interchange: a capsule with a 3px white border holding the interests as text toggles (pressed: amber text with an amber underline stroke). One amber line leaves it and runs down a column of stations sized by sample score, with a wide display numeral (amber at 8+, white at 5+, grey below) and the title, mono place and date. Changing interests re-sizes stations and rolls the numerals. Labelled "Sample".

### Details panel

`src/components/EventDetails.tsx`. A native dialog on Surface: a bottom sheet up to 88dvh on phones, a 30rem right drawer from 768px, rounded on its open edge, sliding in on the drawer ease. Carries the panel score numeral (display 3xl), the title, why it fits and the facts.

### Scoring board

`src/components/PosterStage.tsx`. While first scores arrive: a Surface card with a heavy white rule above and below the place name, titles in three wide-display tiers sized from the card width, the one being read lit amber with an amber underline, a thin amber progress line, then the titles hand off into tickets.

### Navigation

The Masthead: Ground at 90% with blur, a Track Rule bottom border, 64px tall on the page grid. Wordmark left ("lineup" in display md with a small amber ring for its full stop, a station on your line), text links right in Timetable Grey that turn white on a Surface hover.

## Do's and Don'ts

### Do:

- **Do** use amber (#f5b324) only for your line: scores 8+, the one primary action, the now marker, the route line, focus.
- **Do** take every family colour from `lineOf(type)` in `src/lib/lines.ts`.
- **Do** show state as a mark on the station or ticket: Going fills, Saved adds a dot, a pending score is dashed or outlined.
- **Do** set dates, deadlines and counts in `.type-data` (IBM Plex Mono, tabular figures).
- **Do** set headlines and score numerals in `.type-display` (Archivo, width 118%, weight 800).
- **Do** put every surface on `pageClass`: max width 76rem, 16/24/32px gutters.
- **Do** draw data as hand-built SVG or CSS: route lines, station rings, printed line items.
- **Do** use GSAP only for the landing (`src/pages/landing-motion.ts`) and the scoring board handoff (`PosterStage`, `src/lib/poster.ts`); CSS transitions and keyframes everywhere else (the landing route adds only SVG `animateMotion` dots on its source lines and a frame-counted numeral roll).
- **Do** leave final states under reduced motion: fades stay, movement, rings and sweeps stop.

### Don't:

- **Don't** colour a score, a state or a warning with a line colour.
- **Don't** put two amber actions on one screen.
- **Don't** set prose, buttons or headings in mono.
- **Don't** use photography, stock imagery or illustration.
- **Don't** add resting shadows to cards; tickets lift on hover only.
- **Don't** put amber on paper: it fails contrast. On a ticket, amber appears only on an Ink block.
- **Don't** introduce a light theme or a second page width.
