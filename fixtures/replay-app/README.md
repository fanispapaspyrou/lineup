Replay fixtures for the app in `LINEUP_MODE=replay` (dev and E2E): a frozen clock (`replay.json`)
and recorded scoring responses keyed by `<model> lineup:score/<profile hash>/<sorted event ids>`.
Events come from `fixtures/seed/events.json` (ids 1–6 = a–f). The key here is the acceptance
profile: Athens, local + online, interests ai + robotics, goals "Win a robotics competition this year".
The key includes `SCORING_VERSION` (server/scoring/match.ts): bump it and the hash, so these keys, change. Score outputs are part scores (fit, hands_on, payoff, chance, logistics, 0–2 each).
