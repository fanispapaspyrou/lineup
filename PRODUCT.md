# Lineup — product and art direction

Full spec: docs/SPEC.md. This file records the visual direction (frontend-workflow, fast mode).

## Direction: score lines (v6, Dec 2026; replaces sunrise and amber, which never shipped)

As clean and calm as the user's own sites (meetowly.com, Toldyou), but not a sibling of them: no
serif headline with a highlighted phrase, no sky or glow, no floating pill bar, no app window.

- Idea: the name. Every event is a line, and the better it fits you, the further it runs to ten. A
  sorted list of lines is the product, the hero, the logo and the email.
- Colour: leaf-pale page `#f4f6f2`, green ink `#10261c`. The line has one colour per question, always
  in this order: topic fit `#0c6b46`, payoff `#35a873`, hands-on `#8ed3ae`, getting there `#ff8fa8`.
  Deadlines closing soon are `#b01e52`. No other colours.
- Type: **Manrope** alone (it carries Greek), 600 and tight for headings. Self-hosted, OFL.
- Shape: straight lines with square ends, 8px buttons, no shadows on the page, no cards in the feed.
- Layout: left-aligned on one 70rem grid; space separates sections, not boxes.
- App: one list. Every event has the same shape; the outline of the lines shows the ranking.
- Never: oversized type, cards of different sizes, gradients, pills, words in a chip with a dot.
- Motion: lines draw to their score, stretch or shrink when interests change, and forty shuffled
  lines sort themselves once. Reduced motion shows the final state.
- Tokens live in `src/index.css` `@theme`; `.on-ink` re-points them inside a dark panel.
