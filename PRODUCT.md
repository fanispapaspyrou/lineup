# Lineup — product and art direction

Full spec: docs/SPEC.md. This file records the visual direction (frontend-workflow, fast mode).

## Direction: the festival bill (v2, Dec 2026)

- Thesis: your feed is a festival bill, and events are billed by how well they fit you. A 9 is a
  headliner (biggest condensed type, orange score); a 5 is lower on the bill (smaller type, ink
  score); a Quick match is pencilled in (outlined score, no fill). It refuses the SaaS stack of
  identical rounded cards: bill rows are separated by ink rules, not boxed.
- Ground: warm paper. Ink owns the masthead band on every page; signal orange owns the landing
  hero as a full field and marks only headliner scores, the primary action and live status in the app.
- Fonts: **Bricolage Grotesque** at its condensed width (wdth 75, weight 700–800) for billing
  (page titles, event titles, score numerals); **Geist** for body and UI. Mixed case, never caps labels.
- Colour: paper `#f6f3ee`, card `#fffdf9`, ink `#15130f`, ink-soft `#2a2620`, muted `#5f5a52`,
  muted-on-ink `#b9b1a4`, line `#d9d1c4`, accent `#e8491d` (text on paper uses `#b8340f`;
  ink text on the orange field is 4.8:1).
- Shape: controls 12px radius, chips fully round, bill rows square with rules. Comfortable at 390px.
- Desktop (1440×900 projector): a sticky left rail (title, add by link, filters) beside the bill.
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
