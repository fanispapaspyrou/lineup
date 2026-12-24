# Lineup — product and art direction

Full spec: docs/SPEC.md. This file records the visual direction (frontend-workflow, fast mode).

## Direction: covers (v7, Dec 2026; replaces score lines, sunrise and amber, which never shipped)

As clean and finished as the user's own sites (meetowly.com, Toldyou), but not a sibling of them: no
serif headline with a highlighted phrase, no sky, no cobalt, no ruled rails.

- Idea: every event gets a **cover that shows what it is and carries its facts**. A hackathon is a
  code editor against its clock, a competition a podium with its prize, a meetup a map pinned at its
  city, a conference the badge you'd wear, a fellowship the form and the day it closes.
- One colour per type, everywhere: covers, small tiles, calendar days, the email. You learn it.
- Never abstract art: the first covers were folded gradient shapes and read as an art gallery. If a
  drawing could sit in another product, it is wrong. Events' own images were tried too: most pages
  have none, and the rest are logos, screenshots and "Applications closed" banners.
- The covers bring all the colour. The interface around them is white, near-black and grey.
- Colour: page `#ffffff`, tile `#f5f5f7`, ink `#111114`, secondary text `#60606a`. One accent, the
  logo's rose `#e8306a` (`#c0144f` as text), for focus, links and deadlines closing soon.
- Type: **Manrope** alone (it carries Greek), 600 and tight for headings. Self-hosted, OFL.
- Shape: 20px covers and cards, 12px buttons. Shadows only on what stands on something: a cover in
  the deck, a score badge, a piece of the app on a tile.
- Signature: **the deck**, covers standing in an arc with one in front. It is the landing hero, the
  scoring screen and the closing panel.
- App: the top three matches as equal cards, everything else as rows with a small cover.
- Logo: three cards in a line, one in front, white on rose.
- Never: cards of different sizes for rank, words in a chip with a dot, oversized type, coloured
  page backgrounds, stock photos, a flat page of lines.
- Motion: the deck turns, a better match walks to the front, covers fly from the scoring deck into
  the feed. Reduced motion shows the final state.
- Tokens live in `src/index.css` `@theme`; `.on-ink` re-points them inside a dark panel.
