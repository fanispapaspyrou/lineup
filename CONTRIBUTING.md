# Contributing

Thanks for helping build Lineup. This repository is production software with paid external calls, user data and a replay-based offline test harness, so changes need tight scope and verification.

## Ground rules

- Keep changes surgical. Match nearby style and existing abstractions.
- Do not commit secrets. Use `.env` locally and never print live tokens or user data in issues/PRs.
- Do not broaden ingestion sources without an issue that covers source quality, cost, cadence and dedupe.
- Do not weaken cost caps, RLS, SSRF protection, authentication or verification gates.
- Database changes need a migration, updated generated types, both stores (`SupabaseStore` and `MemoryStore`) and contract-test coverage where applicable.
- Extraction, scoring prompt, scoring version or event-card changes usually require replay fixture updates and `docs/SPEC.md` updates.

## Setup

```sh
npm ci
cp .env.example .env   # fill only the values needed for the work
npm run dev
```

Use Node 24 or newer.

## Verification

Before opening a PR, run:

```sh
npm run check
npm run e2e
```

Useful targeted checks:

```sh
npm run test -- server/scoring/scoring.test.ts
npm run test -- server/pipeline/pipeline-units.test.ts
npm run scout:replay
npm run seed:fixtures
npm run stats
npm run sources
npm run answer-key
```

`npm run smoke:live` touches live configuration/services. `npm run answer-key` makes live paid Claude calls (about $0.31, capped). Run them only when the task specifically needs live verification and the required env vars are present, then say exactly what was checked.

## Offline replay contract

Replay mode must never call the real network or paid APIs. If you change extraction input, scoring input, `SCORING_VERSION`, profile/event hashes or prompt semantics, update the recorded fixtures under `fixtures/` in the same PR. A missing replay response is a failing test, not permission to bypass the fixture.

## Scoring and extraction rules

- Facts are extracted once per event URL. Per-user scoring must not re-judge stable event facts.
- Fields extracted from pages need verbatim evidence and validation in code.
- Per-user model output should stay small; deterministic caps and logistics belong in code.
- Bump `SCORING_VERSION` when scoring semantics or scored inputs change.
- Keep heuristic scores below 8. They are a pre-ranker/fallback, never an AI-quality match.

## Database and privacy

- User-facing reads must respect RLS and use the user-scoped store path.
- Service-role-only functions must explicitly revoke public/anon/authenticated access.
- New event fields readable by users need explicit column grants.
- Treat user profiles, statuses, scores, emails and watched sources as private data.

## Issues and PRs

Use the issue templates. They assign `nikolas-sapa` by default so work is triaged. For larger changes, agree on scope in an issue first.

PRs should include:

- linked issue or clear problem statement;
- acceptance criteria and how each was verified;
- migration/backfill/rollout notes;
- cost and privacy impact;
- any checks not run and why.

## Documentation

Update `docs/SPEC.md` when behavior, architecture, scoring, database shape, operational commands or acceptance expectations change. Update `README.md` only for user-visible feature changes.

## License

Lineup is released under the [MIT License](LICENSE). By contributing, you agree that your contribution is licensed under the same terms.
