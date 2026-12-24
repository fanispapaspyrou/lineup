# Lineup — product and art direction

Full spec: docs/SPEC.md. This file records the visual direction (frontend-workflow, fast mode).

## Direction: amber and paper (v4, Dec 2026; replaces the night metro map)

Why it changed: next to the user's newer sites, Lineup looked dark, small and slow to get to the
point. The first ticket started 519px down a phone screen.

- Idea: the ticket is the device. Its body says what an event is and why it fits you; the stub you
  would tear off carries the score. The landing poster, the feed, the share image and the digest
  are all built from it.
- Colour: flat fields meeting edge to edge. Amber `#ffb81c`, ink `#161616`, paper `#ffffff`, ground
  `#eeeeea`. Amber marks a score of 8+ and the page's own voice (landing, sign-in). Ink always sits
  on amber (11:1); amber is never text on a light ground.
- Type: **Sofia Sans Extra Condensed** 850 for headlines, event titles and scores; **Sofia Sans**
  for text. Both carry Greek, because event titles do. Self-hosted in `public/fonts` (OFL).
- Shape: square corners, no hairlines, no shadows at rest, no pills, no coloured dots. The only
  curves are the punch holes on a ticket.
- Families: Build red, Learn blue, Funding green, Work & study plum, as a small bar before the type.
  A family colour never means a score.
- App: "Your lineup" and Add event on one line, views and filters under it (behind one button on
  phones), then the tickets. The best three print as tickets, the first one large; the rest are
  rows. Saved, Going and Dismissed are rows only.
- State is a mark: a rubber stamp on the stub (Saved, Going). Dismiss tears the stub off.
- Landing: one-line headline, live sample tickets that re-score by interest, then We scout / We
  score / You go, the kinds of event, answers in the open, and the close.
- Motion: tickets are dealt in, stubs loosen on hover and tear on dismiss, scores roll up one step.
  Reduced motion leaves every final state in place.
- Tokens live in `src/index.css` `@theme`; `.on-ink` and `.on-amber` re-point them inside a panel.
