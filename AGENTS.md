# Qwixx Strength Lab — Codex Guide

This repository contains a playable Qwixx trainer, a local 2–4 player iPad
mode, durable human-game history, and a separate high-throughput Python
simulator. Treat this file as the working contract for future Codex sessions.

## Product contract

- The current browser UI is accepted. Do not redesign it, move the tablet
  scorecards, resize the center dice block, or materially change its contrast
  unless the user explicitly asks.
- Preserve standard Qwixx rules, simultaneous white actions, colored active-
  player actions, row locking, penalties, scoring, and end-game behavior.
- Human-involved trainer and local multiplayer games must remain persistable.
- Keep the deterministic game engine independent of React and browser APIs so
  it can later become the authority for online multiplayer.
- `race-to-lock` is the default trainer policy. `heuristic-v2` remains the
  move-quality assessment reference unless benchmark evidence justifies a
  deliberate change.

## Architecture map

| Area | Main files | Responsibility |
| --- | --- | --- |
| UI | `app/game-client.tsx`, `app/globals.css` | Trainer and local iPad play |
| Rules and bots | `lib/qwixx.ts` | Serializable state, commands, rules, policies |
| History client | `lib/game-history-client.ts` | Ordered batches, retry, snapshots, page-exit beacon |
| History validation | `lib/game-history.ts` | Payload validation and final-stat derivation |
| History API | `app/api/games/sync/route.ts` | Same-origin, token-protected, idempotent writes |
| Database | `db/schema.ts`, `db/index.ts`, `drizzle/` | Neon/Drizzle schema and migration |
| Simulation | `python/src/qwixx_sim/` | Vectorized NumPy research simulator |
| Benchmarks | `scripts/benchmark-*.ts` | Reproducible bot comparisons |
| Tests | `tests/`, `python/tests/` | Engine, persistence, render, and simulator checks |

See `docs/ARCHITECTURE.md`, `docs/DATABASE.md`, and
`docs/CODEX_HANDOFF.md` before making cross-cutting changes.

## Local setup

Requirements: Node.js 22.13 or newer, npm, and Python 3.10 or newer.

```bash
npm ci
cp .env.example .env
npm run dev
```

For database-backed history, set a pooled Neon Postgres connection string in
the server-only `DATABASE_URL`. The application does not require a Neon API
key. Never expose either credential in client code or a `NEXT_PUBLIC_*`
variable, and never commit `.env`.

Python setup is independent:

```bash
python -m pip install -e ./python
qwixx-sim --games 100000 --players 3 --skills 0.55,0.72,0.9 --seed 42
```

## Verification gates

Run these before handing off code changes:

```bash
npm test
PYTHONDONTWRITEBYTECODE=1 PYTHONPATH=python/src \
  python -m unittest discover -s python/tests -v
git diff --check
```

For bot changes, also run the relevant seeded benchmark and record its exact
arguments. Do not present a single unbalanced tournament as policy evidence.

## Persistence invariants

- `GameState` and `GameCommand` are the replay source of truth.
- Every move has a monotonically increasing per-game `sequence`.
- Writes are idempotent on `(game_id, sequence)`.
- A session update is accepted only when its random write token hashes to the
  stored SHA-256 value.
- Store credentials only in the server runtime. Browser payloads never contain
  `DATABASE_URL` or a Neon management key.
- Schema changes must be additive by default, represented in Drizzle, and
  generated with `npm run db:generate`.
- Never run a production migration or deploy without explicit approval after
  verifying the migration on a temporary Neon branch.

## Current operational state

- Source commit before this documentation work: `b90a49e`.
- The production Sites runtime already has a pooled `DATABASE_URL` secret.
- `drizzle/0000_smooth_sheva_callister.sql` was successfully tested on Neon
  branch `mcp-migration-2026-08-01T12-51-18` (`br-autumn-silence-as89hr4t`).
- The migration has **not** been applied to production, and the persistence
  build has **not** been deployed. Do not claim production history works until
  both actions are approved, performed, and verified.
- GitHub repository: `https://github.com/KatsGNTR/Quixx.git`. It was empty at
  handoff; this local checkout is the authoritative source archive.

## Likely next work packages

1. With explicit approval, apply the verified migration to the production Neon
   branch, deploy the current checkpoint, and run a smoke game.
2. Add an authenticated game-history/stats view with privacy and deletion
   controls.
3. Calibrate the strength estimate from collected human games.
4. Build online rooms around a server-authoritative `GameState` and ordered
   `GameCommand` stream; keep this separate from local pass-and-play.

## Editing hygiene

- Preserve unrelated user changes and keep commits narrowly scoped.
- Use `rg` for code search and additive patches for edits.
- Do not commit build output, dependencies, caches, database dumps, or secrets.
- The `examples/d1/` folder is starter reference material; production history
  uses Neon, not D1.
