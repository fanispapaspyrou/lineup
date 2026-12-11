---
name: Lineup
description: Tech events billed by how well they fit you, on a festival poster of warm paper and ink.
colors:
  paper: "#f6f3ee"
  card: "#fffdf9"
  ink: "#15130f"
  ink-soft: "#2a2620"
  muted: "#5f5a52"
  muted-on-ink: "#b9b1a4"
  line: "#d9d1c4"
  accent: "#e8491d"
  accent-ink: "#b8340f"
  accent-soft: "#fde7de"
  danger: "#b42318"
typography:
  bill-4xl:
    fontFamily: "Bricolage Grotesque, ui-sans-serif, system-ui, sans-serif"
    fontSize: "6rem"
    fontWeight: 800
    lineHeight: 0.86
    letterSpacing: "-0.02em"
    fontVariation: "'wdth' 75"
  bill-3xl:
    fontFamily: "Bricolage Grotesque, ui-sans-serif, system-ui, sans-serif"
    fontSize: "4.5rem"
    fontWeight: 800
    lineHeight: 0.88
    letterSpacing: "-0.02em"
    fontVariation: "'wdth' 75"
  bill-2xl:
    fontFamily: "Bricolage Grotesque, ui-sans-serif, system-ui, sans-serif"
    fontSize: "3.5rem"
    fontWeight: 800
    lineHeight: 0.9
    letterSpacing: "-0.02em"
    fontVariation: "'wdth' 75"
  bill-xl:
    fontFamily: "Bricolage Grotesque, ui-sans-serif, system-ui, sans-serif"
    fontSize: "2.5rem"
    fontWeight: 800
    lineHeight: 0.95
    letterSpacing: "-0.02em"
    fontVariation: "'wdth' 75"
  bill-lg:
    fontFamily: "Bricolage Grotesque, ui-sans-serif, system-ui, sans-serif"
    fontSize: "2rem"
    fontWeight: 800
    lineHeight: 0.95
    letterSpacing: "-0.02em"
    fontVariation: "'wdth' 75"
  bill-md:
    fontFamily: "Bricolage Grotesque, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.625rem"
    fontWeight: 800
    lineHeight: 1
    letterSpacing: "-0.02em"
    fontVariation: "'wdth' 75"
  body-lg:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 400
    lineHeight: 1.55
  body:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: 1.5
rounded:
  control: "12px"
  card: "16px"
  pill: "999px"
spacing:
  gutter: "16px"
  gutter-sm: "24px"
  row: "24px"
  rail: "352px"
  rail-gap: "64px"
components:
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    padding: "0 24px"
    height: "48px"
  button-primary-hover:
    backgroundColor: "{colors.ink-soft}"
  button-accent:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    padding: "0 24px"
    height: "48px"
  button-ghost:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    padding: "0 24px"
    height: "48px"
  input:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.control}"
    padding: "0 16px"
    height: "48px"
  chip:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.pill}"
    padding: "0 16px"
    height: "44px"
  chip-pressed:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
  chip-hot-pressed:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.ink}"
  masthead:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    height: "64px"
  toast:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    rounded: "{rounded.control}"
---

# Design System: Lineup

## Overview

**Creative North Star: "The Festival Bill"**

Every event is billed by how well it fits the reader. On the landing that is a gig poster; inside the app it is a wall of printed admission tickets. A strong match is a headliner: a bigger ticket with an orange stub and the largest condensed type on the page. A middling match is a regular ticket with an ink score on a paper stub. A Quick match is pencilled in with an outlined numeral. Hierarchy is carried by ticket size, stub colour and type size.

The material is warm paper and printer's ink. An ink masthead band crowns every app page; signal orange is the one loud colour, owning the landing hero as a full field and, inside the app, marking only what matters most. Bricolage Grotesque at its condensed width does all the billing; Geist does the quiet work of UI and body copy. Density is comfortable at 390px and opens into a three-column ticket wall under a sticky filter bar on a projector.

Motion is printed, not performed: scores settle onto the bill when they arrive, the bill re-sorts itself, and the landing sample bill prints in once. Light theme only.

**Key Characteristics:**

- Events as admission tickets: score stub, notches, perforation, warm card stock.
- Score numeral size and colour both encode fit (headliner / support / pencilled).
- Ink masthead band, paper ground, one signal orange.
- Condensed 800 display for billing; mixed case throughout, no caps labels.
- Tactile controls: 12px corners, pill chips, a 0.97 press.

## Colors

Warm, low-chroma neutrals around a single saturated signal orange.

### Primary

- **Signal Orange** (accent): the landing hero field, headliner ticket stubs, the "8+ only" and "Closing soon" chips when on, the Going action when pressed, the live scoring dot, focus outlines, caret and selection. Also allowed as decoration on paper (link underlines, list markers), never as body text on paper.
- **Burnt Orange Ink** (accent-ink): the orange that may be read as text or small icons on paper (unverified warnings, goer icon, link hover); it clears contrast where the signal orange does not.
- **Orange Wash** (accent-soft): only the 3px focus halo on inputs.

### Neutral

- **Poster Paper** (paper): page ground everywhere; text colour on ink.
- **Fresh Sheet** (card): fill for inputs, chips and ghost buttons, a step lighter than paper so controls read as pressable.
- **Printer's Ink** (ink): text, masthead and footer bands, primary buttons, pressed chips, the headliner rule.
- **Soft Ink** (ink-soft): hover for ink surfaces.
- **Faded Ink** (muted): secondary text on paper; stroke of the pencilled numeral.
- **Ink Margin** (muted-on-ink): secondary text on ink surfaces.
- **Pencil Line** (line): skeleton fills and scrollbar track. Rules and control borders use ink at 25-30% opacity instead.
- **Correction Red** (danger): error text and the invalid input border.

### Named Rules

**The One Signal Rule.** Orange is a signal, not a theme colour. In the app it marks headliner scores, the hot filter, the active tab, the Going state, live status and focus; nothing else is filled orange.
**The Readable Orange Rule.** Orange text on paper uses accent-ink. Signal orange appears as text on paper only at headliner numeral sizes (bill-3xl and up), and as type colour on ink.
**The Orange Field Rule.** On the orange field, text and the primary action are ink; the wordmark's full stop turns paper so it does not vanish.

## Typography

**Display Font:** Bricolage Grotesque, self-hosted variable (wdth 75-100, weight 500-800), with ui-sans-serif fallback
**Body Font:** Geist, self-hosted variable (weight 400-600), with ui-sans-serif fallback

**Character:** a condensed, slightly quirky grotesque shouted at poster sizes, paired with a neutral, engineered sans for everything you read or tap.

### Hierarchy

- **Billing** (800, wdth 75, -0.02em): every heading, event title, score numeral and the wordmark, through the bill-md to bill-4xl ramp. Line height tightens as size grows (1 down to 0.86); score numerals use a 0.8 line height and tabular figures.
- **Body Large** (400, 1.125rem): ledes under page titles, the headliner's "why it fits" line, the privacy page.
- **Body** (400, 1rem): UI text, meta lines, chips, inputs.
- **Label** (600, 1rem): field labels, button text, the event type, view tabs. Mixed case.

### Named Rules

**The Billing Step Rule.** Ticket size and type size follow the score. A headliner ticket has an ink bill-3xl/4xl numeral on an orange stub and a bill-lg/xl title; a support ticket has an ink bill-2xl numeral on a paper stub and a bill-md title; a pencilled ticket has an outlined bill-xl numeral. Never bill two tiers at the same size.
**The No Caps Rule.** Mixed case everywhere; no uppercase tracked labels.

## Layout

Mobile-first single column with 16px gutters (24px from sm, 32px from lg). The lineup uses a 1280px container (its masthead matches): the title, live status and add-by-link share a header row (add-by-link 448px wide on the right from lg), then the filter bar (sticky at the top from sm, with a paper fill and a 1px ink/10 baseline; it scrolls away on phones so the wall gets the screen), then the ticket wall. From xl the wall sits on one shared 6-column grid so every row shares gutters: a lone headliner spans 6, two span 3 each, three span 2; regular tickets span 2. Below xl: headliners one per row (two from lg), tickets one column on phones and two from sm. Gaps are 20px. Focused elements scroll clear of the sticky bar (`scroll-padding-top: 10rem` from sm). Other pages center a 768px column; landing and footer share the 1152px container. Auth sits in a 448px column; privacy in a 672px reading column.

Tickets carry 20px vertical padding with 8px between their parts; the stub is 84px wide (124px for a headliner from sm). Quick filters and type chips each scroll in a masked row on phones and wrap from sm. Fixed elements respect safe-area insets; the feed reserves bottom padding for the toast.

## Elevation & Depth

Mostly flat. Depth comes from tonal bands (ink masthead, orange field, ink closing band). Tickets are the one resting surface with a shadow, because they are physical objects on the wall; things that float above the page take the float shadow.

### Shadow Vocabulary

- **Float** (`box-shadow: 0 12px 32px -8px rgb(21 19 15 / 0.45)`): the toast and the landing sample bill only.
- **Focus Halo** (`box-shadow: 0 0 0 3px #fde7de`): focused inputs, with the border turning ink.
- **Ticket** (`filter: drop-shadow(0 1px 1px ink/7%) drop-shadow(0 8px 14px ink/9%)`): resting tickets. A drop-shadow, not a box-shadow, so it follows the notches.
- **Ticket lifted** (`drop-shadow(0 2px 2px ink/7%) drop-shadow(0 18px 26px ink/16%)`): a hovered ticket.
- **Raised Segment** (`shadow-control`): the active view tab inside its tray.
- **Panel** (`0 -12px 40px -12px ink/35%` for the sheet, `-16px 0 48px -16px` for the drawer): the details panel over a 38% ink backdrop.

### Named Rules

**The Ticket Rule.** An event is a ticket, never a generic card: it always has the score stub, the two notches cut at the perforation and the punched-dot perforation. Nothing nests inside a ticket except its own text and footer actions; details live in the panel, not in an expanding ticket.

## Shapes

Three corner values. Controls (buttons, inputs, action buttons, toast, skeleton blocks) take gently rounded 12px corners. Chips, the "Added by you" tag, the Who's Going toggle and status dots are fully round. Card radius (16px) belongs to tickets, the details panel's leading corners and the landing's ink sample-bill panel. Empty, no-match and error states sit in a dashed 2px line outline with the card radius: a ticket not yet printed. Landing section openers stay square, defined by rules.

## Components

### Buttons

Tactile and decisive: 48px tall, 12px corners, semibold, press to 0.97 on the CSS `scale` property over 150ms.

- **Primary:** ink fill, paper text, hover soft ink. The default action on paper, and "Get started" on the orange field.
- **Accent:** orange fill, ink text, hover 90% orange. Reserved for the call to action on ink surfaces.
- **Ghost:** fresh-sheet fill, 1px ink/25 border that turns full ink on hover.
- **Disabled:** 50% opacity, no press.

### Chips

- **Style:** pill, fresh-sheet fill, 1px ink/20 border, ink text; hover border goes full ink. 44px tall in forms, 40px in the filter bar. Type chips are a quieter second tier: ink/5 fill, no border.
- **State:** pressed fills ink with paper text. The "hot" filters (8+ only, Closing soon) fill orange with ink text. State rides on aria-pressed.

### Ticket (signature)

The event, billed in three tiers. The stub holds the score numeral and "of 10" at the top (scores settle in with scale 1.25 to 1 plus a 4px blur over 380ms, keyed so a new score replays it) and, at the bottom, the people-going count and the printed start date (day in billing type over the short month, above a hairline), as on a real ticket stub. The body: type and place, status tags (Added by you, Not eligible, Closes in N days), the condensed title (three lines at most), dates and organiser, the "why it fits" line (two lines, three and Body Large on a headliner), and a footer above a 1px ink/10 rule with the deadline or access on the left (it wraps, never truncates) and 44px buttons for Save, Going (labelled on headliners) and, after a hairline divider, Dismiss (Restore and Remove in Dismissed). Going's icon is a small ticket; Dismiss is an eye struck through; × only ever means Close. The title is the button that opens the details; its hit area stretches over the whole ticket, and the footer buttons sit above it. Hover (fine pointers only) lifts 3px and zooms 1.5% over 200ms with the lifted shadow; keyboard focus on the title does the same and shows the focus ring. When scores land, tickets FLIP to their new place in both axes over 450ms.

### Details panel

A native modal dialog: a 480px drawer from the right from md, a bottom sheet (88% of the viewport, 16px top corners) on phones. It slides in from its edge over 400ms on the drawer curve `cubic-bezier(0.32, 0.72, 0, 1)`; reduced motion fades. Header: the score numeral, type and place, title, dates, a 44px close button. Body: "Why it fits you" with the reason in Body Large and the score breakdown as pip rows (one pip per point, ink for scored, line for missing) plus the cap note; About; the facts list (access, prizes, travel support, selectivity, cost); Who's Going; unverified warnings; then a quiet "Dismiss, not for me". Footer: "Open event page" (primary, full width) over a four-up row of Save, Going, Calendar and Ask AI, icon over label on phones. Escape, the close button, the backdrop and Back all close it; focus returns to the ticket's title.

### Inputs / Fields

- **Style:** 48px, fresh-sheet fill, 1px ink/25 border, 12px corners, 16px padding (48px left when a leading icon sits inside).
- **Focus:** border turns ink plus the orange-wash focus halo; hover darkens the border to ink/50; the caret is orange.
- **Error:** danger border via aria-invalid, danger text below with role="alert".

### Navigation

- **Masthead:** a 64px ink band with the paper wordmark and 44px link targets that hover to soft ink.
- **View tabs:** a four-up segmented control in an ink/5 tray; the active tab is a raised fresh-sheet segment with ink text, inactive tabs are muted.
- **Wordmark:** "lineup." in bill-md, the full stop in signal orange (paper on the orange field).

### Toast

Ink, 12px corners, float shadow, slides up from the bottom over 320ms with an orange text Undo action.

## Do's and Don'ts

### Do:

- **Do** take every colour, size, radius and easing from the `@theme` tokens in `src/index.css`.
- **Do** bill by score: size and colour step down together from headliner to support to pencilled.
- **Do** bill each event as a ticket with its stub, notches and perforation; landing lists keep their ink rules.
- **Do** use the strong ease-out `cubic-bezier(0.23, 1, 0.32, 1)` for UI transitions and keep them at 150ms for state changes.
- **Do** keep reduced motion to fades only: no translate, scale, blur, FLIP or press shrink.
- **Do** give every tappable target at least 44px.

### Don't:

- **Don't** turn tickets into generic rounded cards: no ticket without its stub, no nested boxes inside one, no expanding ticket (details go in the panel).
- **Don't** fill anything orange in the app beyond headliner stubs, the hot filters, the Going state, live status and focus.
- **Don't** set signal orange as small text on paper; use accent-ink.
- **Don't** use uppercase tracked labels or eyebrow text above headings.
- **Don't** animate anything on page load except the landing sample bill.
