# Qwixx Strength Lab — Codex Guide

This file is the working contract for future Codex sessions. Keep it concise,
current, and aligned with the durable references in `docs/`.

## Read order

Before cross-cutting work, read:

1. `README.md` for the product and repository overview.
2. `docs/plan.md` for priorities, dependencies, and accepted decisions.
3. The relevant work package in `docs/ap/`.
4. The affected reference documents:
   - `docs/ARCHITECTURE.md`
   - `docs/DATABASE.md`
   - `docs/UI.md`
   - `docs/OPERATIONS.md`

## Product contract

- Preserve standard Qwixx rules, simultaneous white actions, colored
  active-player actions, row locking, penalties, scoring, and end-game
  behavior.
- Keep the deterministic game engine independent of React, browser APIs, and
  transport code.
- Human-involved trainer and local games must remain persistable.
- Trainer setup supports one human against one, two, or three bots.
- `race-to-lock` remains the trainer default.
- `race-to-lock` is also the live move-review reference. The displayed
  `training-signal-v4` is the uncapped current human-score to fixed-table Race
  seat-shadow score ratio; the point difference is shown alongside it and
  `heuristic-v2` remains available as a benchmark policy.
- Live trainer and local setup draws a seeded random first active seat. Engine,
  replay, simulation, and benchmark callers remain deterministic and opt in
  explicitly when they need randomized starts.
- A human phase with no legal mark is advanced by a canonical automatic `pass`;
  it remains ordered and persistable. `Wasted` is presentation for the existing
  active-player penalty, not a separate rule or command. Automatic-turn,
  next-player, and winner overlays remain mutually exclusive and sequential.
- `training-signal-v4` is explicitly provisional and is not a population
  rating. Do not publish `human-strength-v1-candidate` until every AP-05 data
  and evaluation gate passes.

## UI contract

- The dedicated iPad table mode is accepted. Do not move its scorecards,
  resize the central dice hub, or materially change its contrast unless the
  user explicitly asks.
- Desktop browser layout improvements are approved under
  `docs/ap/AP-01-desktop-layout.md`.
- Desktop work must preserve score-sheet semantics, keyboard access, touch
  targets, legal-move states, and the separate iPad mode.
- Do not couple local-table layout to future online-room transport.

## Architecture map

| Area | Main files | Responsibility |
| --- | --- | --- |
| UI | `app/game-client.tsx`, `app/globals.css` | Trainer and local-table rendering |
| Rules and bots | `lib/qwixx.ts` | Serializable state, commands, rules, policies |
| History client | `lib/game-history-client.ts` | XHR acknowledgements, beacon safety copies, ordered retry, snapshots |
| History validation | `lib/game-history.ts` | Payload validation and final summaries |
| History access and replay | `lib/game-history-access.ts`, `lib/game-history-server.ts`, `lib/game-replay.ts` | Owner scoping, pagination, bounded trends, export, replay validation |
| History UI | `app/history/` | Private score trends, archive, replay controls, export, deletion |
| History APIs | `app/api/games/sync/route.ts`, `app/api/history/` | Idempotent writes and owner-scoped reads/mutations |
| Database | `db/`, `drizzle/` | Neon/Drizzle schema and migrations |
| Simulation | `python/src/qwixx_sim/` | Vectorized NumPy research simulator |
| Tests | `tests/`, `python/tests/` | Engine, persistence, render, and simulator checks |

## Persistence invariants

- `GameState` and `GameCommand` are the replay source of truth.
- New games use game-state version 4 and carry a deterministic trainer Seat
  Shadow. It follows the live dice, opponent actions, shared locks, and game
  end while keeping only an independent private score sheet. Replay must
  continue to accept versions 1, 2, and 3 with their original assessment and
  shadow semantics; never reinterpret an older command stream with newer rules.
- Every move has a monotonically increasing per-game `sequence`.
- Writes are idempotent on `(game_id, sequence)`.
- A session update is accepted only when the supplied random write token hashes
  to the stored SHA-256 value.
- Snapshots optimize replay; they do not replace the ordered command stream.
- Stable Sites user IDs authorize account history; email is display metadata
  and a one-time bridge for older trusted rows, never the ongoing owner key.
- Direct detail, export, and delete queries include the owner predicate and
  return the same not-found response for missing and foreign games.
- Anonymous games are never implicitly claimed. A local table game belongs to
  the signed-in host present on its first durable write.
- Do not create a durable session before the first accepted command.
- Lifecycle maintenance may select only compact metadata and counts, never
  state, command, identity, credential, or token payloads.
- Database credentials and administrative keys remain server-only.
- Schema changes are additive by default, represented in Drizzle, and generated
  with `npm run db:generate`.
- Test migrations on a temporary Neon branch and obtain explicit approval
  before applying them to production.

## Current operational state

Last verified: 2026-08-22.

- Authoritative GitHub repository: `https://github.com/KatsGNTR/Quixx.git`,
  default branch `main`, public visibility.
- Live site:
  `https://qwixx-strength-lab.sora-mastery.chatgpt.site`.
- Hosting: OpenAI Sites with a Cloudflare-compatible vinext worker.
- Current saved Sites release: version 28, recorded by tag
  `prod-sites-v28`.
- GitHub Actions runs the required `Required checks` job for pull requests and
  `main`. Branch protection requires it, enforces current-base checks for the
  owner, requires linear history and resolved conversations, and blocks force
  pushes and branch deletion.
- Production database: Neon project `ancient-voice-54676683`, branch
  `br-soft-poetry-ash31l78`, database `neondb`, AWS `eu-central-1`.
- The Neon organization is on the Free plan. The production branch is
  intentionally unprotected because Neon branch protection requires a paid
  plan; the configured history window is six hours.
- Migrations `0000_smooth_sheva_callister.sql` and
  `0001_sour_silver_centurion.sql`, and `0002_nasty_lenny_balinger.sql` are
  applied in production.
- The five Qwixx history tables, two foreign keys, and expected indexes were
  verified after migration.
- Durable history begins with the first accepted command. Sync health is
  visible, stale sessions transition to `abandoned`, and bounded retention is
  enforced by opportunistic six-hour maintenance.
- Normal incremental sync uses same-origin XHR so every success has an HTTP
  acknowledgement. Newly recorded command groups also receive an immediate
  best-effort beacon safety copy. When a new game replaces a recorder, the
  retired recorder sends a final safety copy and drains every pending ordered
  batch before disposal.
- Completed history is owner-scoped and rate-limited. Commands drive replay;
  validated snapshots only accelerate it. Per-game export and cascading
  deletion are live.
- History score trends read only owner-scoped compact final-score fields from
  the newest 500 retained games; name, mode, and table-size filters are local to
  the signed-in History page. Each participant uses their own chronological
  completed-game numbers, with one observed point per game and a least-squares
  trend line. A selected participant receives client-derived average-score,
  slope, neutral expected-win, actual-win, expected-rank, and actual-rank
  metrics with explicit fractional tie handling.
- Trainer and local multiplayer persistence smoke tests passed. Synthetic smoke
  records were removed afterward.
- Human actions with no legal mark now persist an automatic pass and display
  `Skipped` or penalty-bearing `Wasted` feedback for 1.6 seconds. Full-screen
  turn, active-player, and winner feedback is sequenced rather than overlaid.
  Live setup randomizes the first active seat from a recorded seed, including
  complete bot-first openings.
- The Sites runtime has `DATABASE_URL` configured as a secret.
- An isolated Neon reset-from-parent recovery drill passed on 2026-08-01; its
  disposable branch was deleted after verification.
- The application does not need `NEON_API_KEY`. Never reuse a key pasted into
  a conversation; revoke and rotate exposed keys.

## Verification gates

Run these before handing off runtime code changes:

```bash
npm test
npm run check:docs
PYTHONDONTWRITEBYTECODE=1 PYTHONPATH=python/src \
  python -m unittest discover -s python/tests -v
git diff --check
```

Documentation-only changes require at least link/path validation and
`git diff --check`. Run the full suite when documentation changes affect
commands, package metadata, generated artifacts, or runtime assumptions.

For bot changes, run the relevant seeded benchmark and record its exact
arguments. Never present a single unbalanced tournament as policy evidence.

## Release safety

1. Keep source changes narrow and review the exact diff.
2. Verify a clean, pushed source commit.
3. Test schema changes on a temporary Neon branch.
4. Obtain explicit production approval.
5. Apply and verify the production migration before deploying dependent code.
6. Build and deploy the exact validated source.
7. Smoke-test trainer and local multiplayer writes plus history list, detail,
   replay, export, and deletion.
8. Verify ordered moves, snapshots, completion data, owner isolation,
   identity behavior, and idempotency.
9. Remove synthetic smoke records.

See `docs/OPERATIONS.md` for the full runbook.

## Documentation maintenance

- Keep only `README.md` and `AGENTS.md` as repository-level Markdown files
  outside `docs/`.
- Put durable reference documentation in `docs/`.
- Keep priorities and accepted decisions in `docs/plan.md`.
- Put each fully specified future work package in its own `docs/ap/*.md`
  file.
- Update operational state immediately after production migrations or
  deployments. Do not leave one-time handoff documents as parallel sources of
  truth.
- Repository documentation is written in English for consistency.

## Editing hygiene

- Preserve unrelated user changes and keep commits narrowly scoped.
- Use `rg` for search and additive patches for manual edits.
- Do not commit build output, dependencies, caches, database dumps, or secrets.
- Keep `.env` ignored and `.env.example` free of live credentials.
- `examples/d1/` is reference material; production history uses Neon.
