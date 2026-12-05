Replay fixtures for the app in `LINEUP_MODE=replay` (dev and E2E): a frozen clock (`replay.json`)
and recorded scoring responses keyed by `<model> lineup:score/<profile hash>/<sorted event ids>`.
Events come from `fixtures/seed/events.json` (ids 1–6 = a–f). The key here is the acceptance
profile: Athens, local + online, interests ai + robotics, goals "Win a robotics competition this year".
If the profile hash or card format changes, `server/scoring/replay-fixture.test.ts` fails with the new key.
