# Architecture

## Runtime overview

```mermaid
flowchart TD
    UI["React game UI"] --> Engine["Deterministic rules engine"]
    Engine --> Recorder["History recorder"]
    Recorder --> API["Same-origin sync API"]
    API --> DB["Neon Postgres"]
    Engine --> Bench["TypeScript bot benchmarks"]
    Sim["NumPy simulator"] --> Research["Bootstrap research outputs"]
```

The browser and research simulator deliberately share game concepts, not a
runtime. The browser prioritizes exact interactive rules and replayable
commands. The Python simulator prioritizes vectorized throughput.

## Browser game

`lib/qwixx.ts` owns the serializable `GameState`/`GameCommand` model, legal
move generation, scoring, locks, turn transitions, end-game detection, and bot
policies. It has no React or browser dependency. A seeded state plus an ordered
command stream can therefore be replayed and can later run on an authoritative
multiplayer server.

`app/game-client.tsx` renders the trainer and local-table modes. It delegates
all rule changes to the engine and passes each accepted transition to
`GameHistoryRecorder`. Bot turns use `advanceBotsWithTrace`, which exposes each
bot command and resulting state so bot actions are logged just like human
actions.

Important engine features for future online play:

- `whitePending` represents simultaneous white-phase choices.
- `pendingWhiteLocks` accumulates same-roll locks before the colored phase.
- commands and state are JSON-serializable;
- deterministic seeds support tests, replays, and matched tournament games.

## Bot policies

| Policy | Purpose |
| --- | --- |
| `heuristic-v1` | Original one-step baseline |
| `heuristic-v2` | Phase-aware score/opponent heuristic and assessment reference |
| `race-to-lock` | Markov-table-inspired independent race policy; trainer default |

`scripts/benchmark-bots.ts` performs paired-seed, seat-swapped head-to-head
games. `scripts/benchmark-constellations.ts` evaluates mixed compositions and
rotates policies through seats. Preserve seed reporting and seat balance when
comparing policies.

## History pipeline

`lib/game-history-client.ts` creates a random game UUID and a 32-byte write
token. It queues the initial state, every accepted command, periodic snapshots,
and the latest state. Batches contain at most 64 moves, retry with bounded
exponential backoff, and use a best-effort `sendBeacon` on page exit.

`app/api/games/sync/route.ts` is the only database-facing browser endpoint. It:

- accepts at most 750 KB;
- rejects cross-site requests;
- validates the complete payload with `lib/game-history.ts`;
- obtains optional identity from trusted ChatGPT runtime headers;
- hashes the write token with SHA-256;
- performs parameterized, idempotent Neon writes;
- rejects updates whose token does not match the session.

`lib/game-history.ts` also derives final scores, winners, marks, penalties,
locks, rounds, and assessment counts from a completed state. See
`docs/DATABASE.md` for storage and replay details.

## Python simulation

`python/src/qwixx_sim/` implements a NumPy-vectorized batch simulator and
bootstrap confidence intervals. It returns terminal scores, winner masks,
rounds, penalties, marks, and lock ownership. It currently uses the original
score-and-gap baseline rather than the current TypeScript policies, so results
must not be described as exact browser-bot results.

## Deployment shape

The app is built with Vite/vinext and hosted by ChatGPT Sites on Cloudflare.
Neon is accessed server-side through `@neondatabase/serverless` and Drizzle's
Neon HTTP adapter. `DATABASE_URL` must be a server-only pooled connection
string. The static/browser bundle must never contain database credentials.

The live site and production data path are separate release concerns: a schema
migration must be verified and applied before deploying code that writes to the
new tables.
