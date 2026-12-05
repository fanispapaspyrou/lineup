# Lineup — product and art direction

Full spec: docs/SPEC.md. This file records the visual direction (frontend-workflow, fast mode).

## Direction: festival lineup poster
- Feel: a printed lineup poster on warm paper. Confident display type, lots of air, one hot accent
  that marks what matters (scores, the primary action). Not a SaaS dashboard.
- Fonts: **Bricolage Grotesque** (display, headings, score numerals) + **Geist** (body, UI).
- Colour: paper `#f6f3ee`, card `#fffdf9`, ink `#15130f`, muted `#5f5a52`, line `#ddd6cb`,
  one accent **signal orange `#e8491d`** (text on light uses `#b8340f` for contrast).
- Shape: cards 20px radius, pills fully round. Density: comfortable on a 390px phone.
- Motion: CSS transitions only; scores fade/slide in when the LLM result lands.
- Tokens live in `src/index.css` `@theme`; components use tokens only.
