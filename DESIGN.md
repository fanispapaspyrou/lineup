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

The feed is a gig poster, and every event is billed by how well it fits the reader. A strong match is a headliner: the largest condensed type on the page and an orange score. A middling match sits lower on the bill in smaller ink type. A Quick match is pencilled in with an outlined numeral. Hierarchy is carried by type size and rules, never by boxes.

The material is warm paper and printer's ink. An ink masthead band crowns every app page; signal orange is the one loud colour, owning the landing hero as a full field and, inside the app, marking only what matters most. Bricolage Grotesque at its condensed width does all the billing; Geist does the quiet work of UI and body copy. Density is comfortable at 390px and opens into a sticky rail beside the bill on a projector.

Motion is printed, not performed: scores settle onto the bill when they arrive, the bill re-sorts itself, and the landing sample bill prints in once. Light theme only.

**Key Characteristics:**

- Bill rows divided by horizontal rules, not cards.
- Score numeral size and colour both encode fit (headliner / support / pencilled).
- Ink masthead band, paper ground, one signal orange.
- Condensed 800 display for billing; mixed case throughout, no caps labels.
- Tactile controls: 12px corners, pill chips, a 0.97 press.

## Colors

Warm, low-chroma neutrals around a single saturated signal orange.

### Primary

- **Signal Orange** (accent): the landing hero field, headliner score numerals, the "8+ only" chip when on, the active view tab underline, the Going action when pressed, the live scoring dot, focus outlines, caret and selection. Also allowed as decoration on paper (link underlines, list markers), never as body text on paper.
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

**The Billing Step Rule.** Type size follows the score. Headliner numeral bill-3xl/4xl in orange, title bill-xl/2xl; support numeral bill-xl/2xl in ink, title bill-md/lg; pencilled numeral bill-lg/xl outlined. Never bill two tiers at the same size.
**The No Caps Rule.** Mixed case everywhere; no uppercase tracked labels.

## Layout

Mobile-first single column with 16px gutters (24px from sm). App pages center a 768px column (max-w-3xl); at lg the feed becomes a two-column grid: a 352px sticky left rail (title, live status, add-by-link, view tabs, filters) and the bill, separated by a 64px gap inside a 1152px container. Landing, masthead and footer share the 1152px container. Auth sits in a 448px column; privacy in a 672px reading column.

Rhythm is vertical: bill rows carry 24px top and bottom padding with 16px between their parts; on sm+ an event's body and actions indent under the title (the numeral column is 64px, 96px on sm). Filter chips scroll in one masked row on phones and wrap from sm. Fixed elements respect safe-area insets; the feed reserves bottom padding for the toast.

## Elevation & Depth

Flat. Depth comes from tonal bands (ink masthead, orange field, ink closing band) and from rules, not shadows. One soft shadow exists for things that float above the page: the undo toast and the landing sample bill panel.

### Shadow Vocabulary

- **Float** (`box-shadow: 0 12px 32px -8px rgb(21 19 15 / 0.45)`): the toast and the landing sample bill only.
- **Focus Halo** (`box-shadow: 0 0 0 3px #fde7de`): focused inputs, with the border turning ink.

### Named Rules

**The Rule-Not-Box Rule.** A list of events is separated by horizontal rules: 3px ink above a headliner, 1px ink at 30% above everything else. Bill rows never get a fill, radius or shadow.

## Shapes

Three corner values. Controls (buttons, inputs, action buttons, toast, skeleton blocks) take gently rounded 12px corners. Chips, the "Added by you" tag, the Who's Going toggle and status dots are fully round. The one card-radius surface (16px) is the landing's ink sample-bill panel. Bill rows and section openers are square, defined by rules: 3px ink for headliners and view-tab underlines, 2px ink to open a landing step, empty state or error, 1px for everything else.

## Components

### Buttons

Tactile and decisive: 48px tall, 12px corners, semibold, press to 0.97 on the CSS `scale` property over 150ms.

- **Primary:** ink fill, paper text, hover soft ink. The default action on paper, and "Get started" on the orange field.
- **Accent:** orange fill, ink text, hover 90% orange. Reserved for the call to action on ink surfaces.
- **Ghost:** fresh-sheet fill, 1px ink/25 border that turns full ink on hover.
- **Disabled:** 50% opacity, no press.

### Chips

- **Style:** pill, fresh-sheet fill, 1px ink/25 border, ink text; hover border goes full ink. 44px tall in forms, 40px in the feed filter row.
- **State:** pressed fills ink with paper text. The one "hot" filter (8+ only) fills orange with ink text. State rides on aria-pressed.

### Bill Row (signature)

The event card, billed in three tiers. A score-numeral column on the left (scores settle in with scale 1.25 to 1 plus a 4px blur over 380ms, keyed so a new score replays it), then type and place, the billing-type title, dates and organiser. Below: the "why it fits" line (Body Large for headliners), access and facts, the Who's Going pill, unverified warnings in burnt orange. A four-up action row (Save, Going, Calendar, Dismiss/Restore) of icon-over-label buttons on phones, inline on sm+; pressed Save fills ink, pressed Going fills orange. When scores land, rows reorder with a 450ms FLIP slide.

### Inputs / Fields

- **Style:** 48px, fresh-sheet fill, 1px ink/25 border, 12px corners, 16px padding (48px left when a leading icon sits inside).
- **Focus:** border turns ink plus the orange-wash focus halo; hover darkens the border to ink/50; the caret is orange.
- **Error:** danger border via aria-invalid, danger text below with role="alert".

### Navigation

- **Masthead:** a 64px ink band with the paper wordmark and 44px link targets that hover to soft ink.
- **View tabs:** a four-up row on a 1px ink/25 baseline; the active tab gets a 3px orange underline and ink text, inactive tabs are muted.
- **Wordmark:** "lineup." in bill-md, the full stop in signal orange (paper on the orange field).

### Toast

Ink, 12px corners, float shadow, slides up from the bottom over 320ms with an orange text Undo action.

## Do's and Don'ts

### Do:

- **Do** take every colour, size, radius and easing from the `@theme` tokens in `src/index.css`.
- **Do** bill by score: size and colour step down together from headliner to support to pencilled.
- **Do** separate lists with rules (3px ink for the top of the bill, 1px ink/30 otherwise).
- **Do** use the strong ease-out `cubic-bezier(0.23, 1, 0.32, 1)` for UI transitions and keep them at 150ms for state changes.
- **Do** keep reduced motion to fades only: no translate, scale, blur, FLIP or press shrink.
- **Do** give every tappable target at least 44px.

### Don't:

- **Don't** box events in rounded, shadowed cards.
- **Don't** fill anything orange in the app beyond headliner scores, the hot filter, the active tab, the Going state, live status and focus.
- **Don't** set signal orange as small text on paper; use accent-ink.
- **Don't** use uppercase tracked labels or eyebrow text above headings.
- **Don't** animate anything on page load except the landing sample bill.
