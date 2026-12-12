# Lineup — product and art direction

Full spec: docs/SPEC.md. This file records the visual direction (frontend-workflow, fast mode).

## Direction: night metro map (v3, Dec 2026; replaces the festival bill)

Why it changed: a designer's review asked for less text, more visuals and strict alignment. The
user chose dark everywhere, Archivo + IBM Plex Mono, and simplified tickets.

- Thesis: your lineup is a metro line through the coming weeks. Every opportunity is a station,
  sized by how well it fits you. An 8+ is an interchange: amber, with a second ring. Four families
  are four lines: Build (hackathons, competitions) red, Learn (conferences, meetups, workshops,
  summer schools) blue, Funding (fellowships, scholarships) green, Work & study (internships,
  Erasmus) violet. Line colours mean family only, never score.
- Amber means "your line" only: 8+ scores, the one primary action, the now marker and focus.
- State is a mark on the station: Going fills it and Saved adds a dot.
- App: the title and add-by-link sit on one baseline. Under them is the route line for the next 8
  weeks: today on the left with a live now marker, stations stacking upwards when they crowd, and
  a legend of family counts. Next comes a sticky filter bar of words, not chips: pressed ones get
  an underline stroke, and each row is one sideways-scrolling line. No pill-and-dot chips anywhere. Then the ticket wall: equal-height transit cards in a 1 / 2 / 3-column grid, with no
  headliner tickets.
- Ticket (v3.1): a printed paper ticket torn off a thermal roll: paper `#f2eee4`, ink `#17181b`,
  zigzag top and bottom edges. The score is in an ink box (amber numeral on ink for 8+, an ink
  outline for 6–7, a dashed outline while pending). Then the family stroke + type + place, the
  title, a two-line reason, and printed line items with dotted leaders: the four score parts, then
  dates and the deadline. Actions and a barcode sit at the foot. Status is a rubber stamp over the
  barcode (Saved, Going, Void). Tickets print in: they feed out top first in line-sized steps,
  queued one after another; the landing's sample feeds out of a printer slot on scroll.
- Landing: the hero is the metro diagram. Four source lines merge into the "You" interchange,
  whose interests (text toggles) re-score Alex's sample. One amber line then leaves past score-sized
  stations. Below it come How it works as a three-station rail, a sample ticket with four
  callouts, and a short close. Sections are separated by a tone change (surface bands), not rules.
- Fonts: **Archivo** (variable). Display uses font-stretch 118% at weight 800 (`.type-display`),
  for page titles, section titles and score numerals; body and UI use its normal width. **IBM
  Plex Mono** 400/500 is for data only: dates, counts, axes, deadlines (`.type-data`).
  Self-hosted in `public/fonts`.
- Colour: ground `#0e0f12`, surface `#17191e`, surface-2 `#20232a`, fg `#f1efe9`, dim `#a2a6ae`
  (7.2:1 on surface), rule `#2b2f37`, accent `#f5b324`, danger `#ff7a6b`. Lines: build `#f0594a`,
  learn `#4f93f2`, fund `#3fba76`, go `#ad8ff6`. Every text pair clears 5.6:1.
- Grid: one page grid, `max-w-page` (76rem) with 16/24/32px gutters, on every screen.
- Motion: CSS in the app, except GSAP for the scoring board (PosterStage); GSAP on the landing. Score digits roll up with one overshoot
  (`settle`), and the now marker pulses. Reduced motion leaves every final state in place.
- Tokens live in `src/index.css` `@theme`; components use tokens only. Dark theme only. DESIGN.md
  holds the full system.
