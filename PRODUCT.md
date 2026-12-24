# Lineup — product and art direction

Full spec: docs/SPEC.md. This file records the visual direction (frontend-workflow, fast mode).

## Direction: the sift (v8, Dec 2026; replaces covers, score lines, sunrise and amber, which never shipped)

As clean and finished as the user's own sites (meetowly.com, Toldyou), but not a sibling of them: no
serif headline with a highlighted phrase, no sky, no cobalt, no ruled rails.

- Idea: **show what Lineup does.** A rolling plane of particles, each one an event on its way in. A
  scan crosses it, most particles dim, and the ones that fit lift off and become the dots of a score.
- **A score is a number and ten dots**, everywhere: hero, feed, details. The dots are the particles.
- No pictures. Abstract covers read as an art gallery and drawn scenes (trophies, laptops) as a
  cartoon; events' own images are mostly missing, logos or banners. Cards carry facts instead.
- Dark where the sift runs (landing hero, closing panel, scoring, beside the sign-up form), white
  everywhere people read and work.
- Colour: near-black `#0b0b0e`, ink `#111114`, white, greys. **One accent, `#f64f1b`, that only means
  "this fits you"**: scores of 8 and up, the particles that become them, the best match's day in the sample month, and the logo's lit dot.
  Links, focus, buttons and deadlines are ink.
- Type: **Manrope** alone (it carries Greek), 600 and tight for headings. Self-hosted, OFL.
- Shape: 20px cards with a hairline ring, 12px buttons, rows divided by a rule.
- App: the top three matches as equal cards, everything else as rows.
- Logo: a field of nine dots with one lit, on near-black.
- Never: illustrations, abstract art, cards of different sizes for rank, words in a chip with a dot,
  oversized type, coloured page backgrounds, stock photos.
- Motion: the sift runs once when the page opens and again when interests change; scores fly from the
  scoring panel into the feed. Reduced motion shows one still frame and the final scores.
- Tokens live in `src/index.css` `@theme`; `.on-ink` re-points them inside a dark panel.
