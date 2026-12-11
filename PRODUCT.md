# Lineup — product and art direction

Full spec: docs/SPEC.md. This file records the visual direction (frontend-workflow, fast mode).

## Direction: the festival bill (v2, Dec 2026)

- Thesis: your feed is a festival bill, and events are billed by how well they fit you. A 9 is a
  headliner (biggest condensed type, orange score); a 5 is lower on the bill (smaller type, ink
  score); a Quick match is pencilled in (outlined score, no fill).
- The lineup as a ticket wall (Dec 2026, replaces bill rows in the app): every opportunity is a
  printed admission ticket on warm card stock. A stub on the left holds the score (orange stub for
  8+, paper stub with ink numeral for 6–7, outlined numeral for a Quick match), cut by two notches
  and a punched perforation. The body bills type and place, the condensed title, dates and
  organiser, the one-line reason, and a footer with the deadline plus Save / Going / Dismiss.
  The 1–3 best AI-scored 8+ matches are headliners: bigger tickets across the top; the rest sit in
  a 1 / 2 / 3-column grid. Hover lifts a ticket 3px and zooms it 1.5% with a deeper drop shadow.
  Tapping a ticket opens its details (score breakdown, about, facts, Who's Going, Calendar,
  Ask AI, Open event page) in a side drawer, a bottom sheet on phones; the open ticket is in the
  URL (`?event=ID`), so Back closes it and a link reopens it.
- Ground: warm paper. Ink owns the masthead band on every page; signal orange owns the landing
  hero as a full field and marks only headliner scores, the primary action and live status in the app.
- Fonts: **Bricolage Grotesque** at its condensed width (wdth 75, weight 700–800) for billing
  (page titles, event titles, score numerals); **Geist** for body and UI. Mixed case, never caps labels.
- Colour: paper `#f6f3ee`, card `#fffdf9`, ink `#15130f`, ink-soft `#2a2620`, muted `#5f5a52`,
  muted-on-ink `#b9b1a4`, line `#d9d1c4`, accent `#e8491d` (text on paper uses `#b8340f`;
  ink text on the orange field is 4.8:1).
- Shape: controls 12px radius, chips fully round, tickets 16px with notches. Comfortable at 390px.
- Desktop (1440×900 projector): title and add-by-link across the top, a sticky filter bar (view
  tabs and quick filters on one row, every type chip visible on a second row), then the wall.
- Motion: CSS in the app; GSAP (+ScrollTrigger, SplitText) on the landing only. One authored moment: when LLM scores land, numerals settle in and the bill
  reorders (FLIP). Presses scale to 0.97; nothing animates on page load except the landing bill.
- Landing bill (Dec 2026): the hero rehearses that moment. Rows print unscored ("Scouted today"),
  numerals count in, rows FLIP to their rank, then headliners grow and their reason unfolds.
  Interest chips (AI, Robotics, Startups, Design) re-run it, so visitors re-bill Alex's sample.
  Reduced motion jumps to the final state. Copy says "opportunities", not "events".
- Landing motion (calm, endorphix-like tempo, `src/pages/landing-motion.ts`): the headline rises
  line by line out of a mask, copy and actions rise 14px, then the bill arrives and starts scoring.
  Below, each ink rule draws left to right before its text rises; section titles rise out of masks.
  In How it works an orange rail fills with the scroll and bills each pencilled-in numeral as it
  arrives (reverses on the way up). No smooth-scroll hijacking. Reduced motion: final state, static.
- Tokens live in `src/index.css` `@theme`; components use tokens only. Light theme only for now.
