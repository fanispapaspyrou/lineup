# Lineup — product and art direction

Full spec: docs/SPEC.md. This file records the visual direction (frontend-workflow, fast mode).

## Direction: covers (v7, Dec 2026; replaces score lines, sunrise and amber, which never shipped)

As clean and finished as the user's own sites (meetowly.com, Toldyou), but not a sibling of them: no
serif headline with a highlighted phrase, no sky, no cobalt, no ruled rails.

- Idea: every event gets a **cover**, the way a record does. It is drawn in code from the event's
  type and id (`src/lib/cover.ts`): one shape repeated along a path, each copy lit by the same
  gradient. The type picks the form (a block turning for a hackathon, rings for a competition), the
  id picks the palette and pose. No image files, no requests, always the same for the same event.
- The covers bring all the colour. The interface around them is white, near-black and grey.
- Colour: page `#ffffff`, tile `#f5f5f7`, ink `#111114`, secondary text `#60606a`. One accent, the
  logo's rose `#e8306a` (`#c0144f` as text), for focus, links and deadlines closing soon.
- Type: **Manrope** alone (it carries Greek), 600 and tight for headings. Self-hosted, OFL.
- Shape: 20px covers and cards, 12px buttons. Shadows only on what stands on something: a cover in
  the deck, a score badge, a piece of the app on a tile.
- Signature: **the deck**, covers standing in an arc with one in front. It is the landing hero, the
  scoring screen and the closing panel.
- App: the top three matches as equal cards, everything else as rows with a small cover.
- Logo: Lineup's own cover (`BRAND_COVER`).
- Never: cards of different sizes for rank, words in a chip with a dot, oversized type, coloured
  page backgrounds, stock photos, a flat page of lines.
- Motion: the deck turns, a better match walks to the front, covers fly from the scoring deck into
  the feed. Reduced motion shows the final state.
- Tokens live in `src/index.css` `@theme`; `.on-ink` re-points them inside a dark panel.
