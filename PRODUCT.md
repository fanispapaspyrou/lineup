# Lineup — product and art direction

Full spec: docs/SPEC.md. This file records the visual direction (frontend-workflow, fast mode).

## Direction: sunrise (v5, Dec 2026; replaces amber and paper, which never shipped)

Lineup belongs beside the user's own sites, meetowly.com and Toldyou (steal-this-launch.vercel.app),
and follows their recipe: a centred serif headline at a calm size with one highlighted phrase, a soft
atmospheric field behind it, the real app in a window under it, then white pages ruled with
hairlines and cells of equal size. Follow those two sites before any generic design rule.

- Idea: Lineup scouts every morning, so the light is a sunrise. It rises behind the landing hero and
  the sign-in card, leaves a trace at the top of app pages, and sets in the landing's closing sheet.
- Colour: white page, ink `#1a1a1e`, hairlines `#e6e6ea`. One accent, ember (`#f0531c` for bars and
  marks, `#c0390b` for text): scores of 8+, links, the second half of a heading. One highlighter
  yellow, `#ffd07f`, used once: "your weekend."
- Type: **Noto Serif Display** (condensed, 450) for headlines and scores; **Manrope** for everything
  else, event titles included. Both carry Greek. Self-hosted in `public/fonts` (OFL).
- Shape: pills for buttons and the nav, 16px cards, 10px controls. Shadows only on the nav, the app
  window and dialogs; cards at rest have a hairline.
- App: title and Add event, one segmented control for the views, filters as plain words, three equal
  cards, one ruled list. No item is bigger than its neighbours: the score says which is best.
- Never: oversized type, flat colour fields behind the app, lopsided cards, words in a pill with a
  coloured dot.
- Motion: the sun comes up once, sections rise in, samples re-sort, scores roll up one step. Reduced
  motion leaves every final state in place.
- Tokens live in `src/index.css` `@theme`; `.on-ink` re-points them inside a dark panel.
