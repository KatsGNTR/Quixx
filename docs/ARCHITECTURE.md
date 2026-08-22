# Architecture

## Runtime overview

```mermaid
flowchart TD
    UI["React browser UI"] --> Engine["Deterministic Qwixx engine"]
    Engine --> Recorder["History recorder"]
    Recorder --> WriteAPI["Same-origin write API"]
    HistoryUI["Authenticated history UI"] --> ReadAPI["Owner-scoped history APIs"]
    HistoryUI --> Replay["Replay validator"]
    Replay --> Engine
    WriteAPI --> DB["Neon Postgres"]
    ReadAPI --> DB
    Engine --> Bench["TypeScript bot benchmarks"]
    Simulator["NumPy simulator"] --> Research["Batch research outputs"]
```

The browser game and research simulator share game concepts but not a runtime.
The browser prioritizes exact interactive rules and replayable commands. The
Python simulator prioritizes vectorized throughput.

## Browser application

`lib/qwixx.ts` owns the serializable `GameState` and `GameCommand` model,
legal-move generation, scoring, locks, turn transitions, end-game detection,
and bot policies. It has no React or browser dependency.

`app/game-client.tsx` renders two product surfaces:

- the browser trainer and standard local-game layout;
- the dedicated full-screen iPad table mode for two to four humans.

All accepted state transitions go through the engine. The live product uses
`advanceAutomationsWithTrace` to combine bot commands with human passes that
have no legal mark. Each step still calls `applyCommand` and is recorded like a
manual human command. UI layout rules and approved responsive changes are
documented in [`UI.md`](UI.md).

`app/game-feedback.ts` is the presentation-only policy for automatic-turn and
endgame feedback. It maps the engine's stable `failed` outcome to the visible
`Wasted` label and selects exactly one full-screen layer at a time. The React
client drains automatic notices before it mounts the active-player or winner
transition; this changes neither engine state nor persistence timing.

Important engine features for future online play:

- `whitePending` represents simultaneous white-phase choices;
- `pendingWhiteLocks` accumulates same-roll locks before the colored phase;
- states and commands are JSON-serializable;
- deterministic seeds support tests, replay, and matched tournaments.

Game creation keeps seat zero as its deterministic default. Live setup opts
into a seeded first-seat draw and persists the resulting `activeIndex` and
advanced RNG state in the true initial state. A bot-first opening is traced only
after the recorder owns that initial state.

## Bot policies

| Policy | Purpose |
| --- | --- |
| `heuristic-v1` | Original one-step baseline |
| `heuristic-v2` | Phase-aware reproducible benchmark policy |
| `race-to-lock` | Markov-table-inspired trainer default and live move-review reference |

`scripts/benchmark-bots.ts` performs paired-seed, seat-swapped head-to-head
games. `scripts/benchmark-constellations.ts` evaluates mixed two-to-four-player
compositions and rotates policies through seats.

Browser policy comparisons must preserve seed reporting and seat balance. The
Python simulator currently uses the original score-and-gap baseline and must
not be described as an exact implementation of current TypeScript policies.

The provisional live `training-signal-v4` is deliberately simpler than a
calibration model. A trainer game owns a fixed-table Seat Shadow: an Expert
Race-to-Lock player state occupying the human's seat without a second table.
Every accepted live human decision gives the shadow the same phase, dice,
opponent state, shared row locks, and active-seat context. Race-to-Lock chooses
independently on its private score sheet. Opponent commands never advance a
second bot simulation; their real effects remain part of the authoritative
live timeline. Shadow marks, locks, and penalties never mutate that timeline.

The signal divides the human's current score by the Seat Shadow's current
score, exposes both values and their point difference, remains unavailable
without a positive shadow denominator, and is not capped. If the private sheet
reaches a terminal condition first it is frozen; otherwise the live game end
finalizes it. Last-decision review also ranks options with Race-to-Lock.

New games therefore use `GameState.version = 4` and store only the private
Seat-Shadow player state plus its active-turn and terminal flags. Replay accepts
versions 1 through 4 with version-specific behavior. Version 1 retains the
original heuristic assessment shape, version 2 retains the direct real-bot
score comparison and Race move-review metadata, and version 3 deterministically
reconstructs its historical full parallel table. Version 4 reconstructs the
fixed-table Seat Shadow from the authoritative live command stream. Initial,
latest, and snapshot states in one sync payload must all declare the same outer
version.

`python/src/qwixx_sim/calibration.py` is a separate offline AP-05 analysis
boundary. It consumes only the declared privacy-safe JSONL schema, keeps whole
account groups on one side of a forward-time validation split, compares a mean
baseline with a versioned ridge candidate, and fails closed when the evidence
gate is not met. It never runs in the production request path.

## History pipeline

`lib/game-history-client.ts` owns browser-side recording:

1. Generate a random game UUID and a 32-byte write token.
2. Wait until the first accepted human or bot command.
3. Send that command together with the complete original initial state.
4. Attach snapshots at sequence zero, every 16 commands, and game completion.
5. Mirror each newly recorded command group once through a best-effort beacon
   safety path.
6. Send normal incremental writes through same-origin XHR, require an HTTP
   acknowledgement, and retry failed batches with bounded exponential backoff.
7. Send one final beacon safety copy and drain every pending 64-command batch
   in the background when another game replaces the recorder.
8. Repeat the best-effort beacon for the oldest pending batch on page exit.

Recorder generations isolate rapid restarts while retired recorders finish
their own ordered queues. The UI observes only a small
waiting/saving/saved/retrying/long-delay state and never receives database
credentials or technical server errors.

The beacon path is redundant and never causes the UI to claim success. Only an
acknowledged XHR response advances the in-memory queue and produces `Saved`.
Database idempotency makes duplicate delivery safe.

`app/api/games/sync/route.ts` is the browser-facing write endpoint. It:

- accepts same-origin JSON payloads up to 750 KB;
- validates complete payload structure;
- reads optional identity only from trusted Sites headers;
- hashes the game write token with SHA-256;
- performs parameterized, idempotent Neon writes;
- rejects a token mismatch for an existing session.

`lib/game-history.ts` validates public payloads and derives completed-game
statistics. See [`DATABASE.md`](DATABASE.md) for the schema, replay rules, and
privacy boundaries.

`app/api/history/` exposes authenticated completed-game list, score-trend,
detail, export, and deletion routes. They derive the owner from the stable
trusted Sites user ID, never from caller input. List queries select only bounded
summary fields. The trend query expands only participant name, kind, and score
from at most 501 recent summaries, then returns the newest 500 games in
chronological order. Commands, state, and snapshots load on detail demand.
Enumeration-prone routes use a per-owner database rate limit, and direct
lookups fail closed with the same response for missing and foreign games.

The History client groups those compact scores into participant-local series.
Each real completed-game score receives the next consecutive game number for
that participant, so another player's intervening game cannot create a gap or
an invented point. Client-side least-squares regression summarizes the score
direction without joining raw observations. Selected-player descriptive
metrics reuse the same compact rows: average score and slope are empirical;
expected win rate (`1 / table size`) and expected rank
(`(table size + 1) / 2`) are explicitly neutral equal-chance baselines.

`lib/game-replay.ts` validates the contiguous command stream and stored final
state through the shared engine. Only snapshots that exactly match a
command-derived state can accelerate seeking. `app/history/` owns replay
presentation and controls, not replay rules.

## Deployment topology

| Layer | Platform | Notes |
| --- | --- | --- |
| Source | GitHub | Public `KatsGNTR/Quixx` repository, `main` branch |
| App and API | OpenAI Sites | vinext/Vite build with Cloudflare-compatible ESM worker |
| Production data | Neon Postgres | Serverless Postgres in AWS `eu-central-1` |

The browser bundle never receives `DATABASE_URL`. The Sites worker accesses
Neon server-side through `@neondatabase/serverless` and Drizzle's Neon HTTP
adapter.

Application and schema releases remain separate concerns. A schema migration
must be compatible and verified in production before code that depends on it
is deployed. The current production history migration was applied and verified
on 2026-08-01.

## Architectural boundaries

- The engine is authoritative for rules and deterministic transitions.
- React owns presentation and interaction orchestration, not rules.
- The history recorder is an asynchronous durability layer, not the engine.
- Snapshots are replay accelerators, not an independent source of truth.
- Stable Sites user IDs are the account-history authorization boundary.
- The Python simulator is a research tool and does not write production data.
- Local pass-and-play remains usable independently of future online rooms.
- Future online transport must validate commands server-side against a
  canonical `GameState`.

## Verification surfaces

- `tests/qwixx-engine.test.ts`: rules, serialization, policies, and seat logic.
- `tests/game-history.test.ts`: payload validation and final summaries.
- `tests/game-history-access.test.ts`: identity, owner scope, pagination, and
  deletion behavior.
- `tests/game-replay.test.ts`: deterministic replay, compatibility, and export.
- `tests/rendered-html.test.mjs`: production artifact rendering.
- `python/tests/test_sim.py`: deterministic simulator and bootstrap behavior.
- `scripts/validate-artifact.sh`: Sites worker and manifest validation.

Release and recovery procedures live in [`OPERATIONS.md`](OPERATIONS.md).
