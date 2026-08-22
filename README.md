# Qwixx Strength Lab

Qwixx Strength Lab is a playable standard-Qwixx trainer with a deterministic
TypeScript rules engine, local pass-and-play for two to four people, durable
human-game history, reproducible bot benchmarks, and a separate high-throughput
Python simulator.

- Live application: <https://qwixx-strength-lab.sora-mastery.chatgpt.site>
- Source repository: <https://github.com/KatsGNTR/Quixx>
- Work plan and decisions: [`docs/plan.md`](docs/plan.md)

## Current status

As of 2026-08-22, the application is deployed on OpenAI Sites and production
game persistence is active on Neon Postgres. Trainer and local multiplayer
games that contain at least one human are saved incrementally from their first
accepted command. A compact status shows whether history is waiting, saving,
saved, or retrying. Signed-in players can open a private, paginated history,
replay completed games through the deterministic engine, export versioned JSON,
and permanently delete individual games. The production path has been
smoke-tested for ordered writes, snapshots, completion summaries, idempotent
retries, owner isolation, and rejection of an invalid game write token.

GitHub Actions validates every pull request with engine, history, production
build, rendered HTML, Python simulator, changed-line, and documentation checks.
The `main` branch requires the combined check and blocks force-pushes and branch
deletion.

The live site is currently private and uses the hosting platform's ChatGPT
sign-in. The GitHub repository is public. No database credential or Neon
management token is included in the browser bundle or repository.

## Product surfaces

### Browser trainer

- One human versus one, two, or three configurable bots.
- A fresh seeded draw chooses the first active seat after `Start game`, so a
  bot may open the match.
- Human white or colored actions with no legal mark pass automatically with
  `Skipped` feedback; an unavoidable no-mark active turn reports `Wasted` and
  applies the standard penalty. Full-screen feedback is shown sequentially so
  it never overlaps the next-player or winner ceremony.
- Standard Qwixx scoring, penalties, row locking, and end-game behavior.
- Legal-move guidance and the explicitly provisional `training-signal-v4`, an
  uncapped current-score ratio against an Expert Race-to-Lock Seat Shadow that
  uses the exact live-game timeline while keeping its own private score sheet.
- Versioned deterministic replay: new games use state version 4 while stored
  version-1, version-2, and version-3 games retain their original behavior.
- Bot policies `heuristic-v1`, `heuristic-v2`, and `race-to-lock`.
- `race-to-lock` is the trainer default and live move-review reference;
  `heuristic-v2` remains a reproducible benchmark policy.

### Local table

- Two to four human players.
- A fresh seeded draw chooses the first roller without moving score sheets.
- Browser layout plus a dedicated full-screen iPad table mode.
- Manual dice flow and simultaneous white actions.
- Local play remains independent of future online multiplayer transport.

### Durable history

- Initial and latest complete game state.
- Ordered human and bot commands.
- A snapshot at sequence zero, every 16 commands, and game completion.
- No database row until the first accepted command.
- Every newly recorded command group receives an immediate best-effort beacon
  safety copy while an acknowledged XHR queue remains authoritative for the
  visible save state.
- Starting another game retires the previous recorder only after every pending
  ordered batch has drained and sends one final beacon safety copy.
- Automated abandoned-session and 24-month completed-game retention.
- Final scores, winners, crosses, penalties, locks, rounds, and assessment
  counts.
- Stable owner attribution from trusted Sites identity headers.
- Private, cursor-paginated completed-game history with detail-on-demand.
- A private score-trend chart with one chronological point per completed game,
  a least-squares regression line, and selected-player metrics for average
  score, score slope, actual/neutral win rate, and actual/neutral average rank;
  filters cover participant name, trainer/local mode, and table size.
- Deterministic replay, per-game JSON export, and owner-scoped deletion.
- Local table games belong to the signed-in host; anonymous games remain
  outside account history.

High-volume simulations and bot-only research tournaments are deliberately not
written to the production history database.

## Repository map

| Area | Main files |
| --- | --- |
| Browser UI | `app/game-client.tsx`, `app/globals.css` |
| Rules and bots | `lib/qwixx.ts` |
| History client and validation | `lib/game-history-client.ts`, `lib/game-history.ts`, `lib/game-replay.ts` |
| History UI | `app/history/` |
| History APIs | `app/api/games/sync/route.ts`, `app/api/history/` |
| Neon/Drizzle | `db/`, `drizzle/`, `drizzle.config.ts` |
| Python simulator | `python/src/qwixx_sim/` |
| Benchmarks | `scripts/benchmark-*.ts` |
| Tests | `tests/`, `python/tests/` |

## Local development

Requirements: Node.js 22.13 or newer, npm, and optionally Python 3.10 or newer.

```bash
npm ci
npm run dev
```

Copy `.env.example` to the ignored `.env` only when local database-backed
history is needed. Set a pooled, server-only `DATABASE_URL`. The application
does not require a Neon management API key.

Python setup is independent:

```bash
python -m pip install -e ./python
qwixx-sim --games 100000 --players 3 --skills 0.55,0.72,0.9 --seed 42
```

## Verification

```bash
npm test
npm run check:docs
PYTHONDONTWRITEBYTECODE=1 PYTHONPATH=python/src \
  python -m unittest discover -s python/tests -v
git diff --check
```

For bot-policy changes, also run the relevant seeded and seat-balanced
benchmark:

```bash
npm run benchmark:bots -- --pairs=10000 --seed=334462
npm run benchmark:constellations -- --games=2000 --seed=12587351
```

## Documentation

- [`AGENTS.md`](AGENTS.md): working contract for Codex and contributors.
- [`docs/plan.md`](docs/plan.md): prioritized work packages and decision log.
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md): runtime boundaries and data
  flow.
- [`docs/DATABASE.md`](docs/DATABASE.md): production persistence model and
  invariants.
- [`docs/UI.md`](docs/UI.md): UI modes, constraints, and approved desktop
  direction.
- [`docs/OPERATIONS.md`](docs/OPERATIONS.md): deployment, secrets, smoke tests,
  and recovery.
- [`docs/RELEASES.md`](docs/RELEASES.md): immutable production provenance and
  rollback candidates.
- [`docs/PYTHON_SIMULATOR.md`](docs/PYTHON_SIMULATOR.md): simulator CLI and
  research notes.
- [`docs/ap/`](docs/ap/): fully specified future work packages.

## Known product gaps

- A persisted game is not resumed from the database after a reload.
- Account-level bulk export is not implemented; export is currently per game.
- The strength value is a live Race Seat-Shadow score ratio, not a
  population-calibrated Elo.
- AP-05 calibration is implemented as a reproducible candidate pipeline but is
  publication-gated until the declared completed-game and account thresholds
  are met.
- Online rooms are not implemented.

Qwixx is a trademark of its respective owner. This independent implementation
does not include publisher artwork or score-sheet assets.
