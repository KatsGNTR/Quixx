# Qwixx Strength Lab

A playable standard-Qwixx implementation with two complementary engines:

- A browser game for human-vs-agent training and local pass-and-play.
- A C-backed NumPy batch simulator for fast self-play, calibration, and
  statistical bootstrap intervals.

For a new Codex session, begin with [`AGENTS.md`](AGENTS.md) and the
[`Codex handoff`](docs/CODEX_HANDOFF.md). Detailed references cover the
[`architecture`](docs/ARCHITECTURE.md) and
[`human-game database`](docs/DATABASE.md). Copy `.env.example` to `.env` for
local configuration; never commit live credentials.

## Browser app

```bash
npm ci
npm run dev
```

The TypeScript rules engine is in `lib/qwixx.ts`. It accepts serializable
`GameCommand` events and produces serializable `GameState` snapshots. The UI
currently supports:

- one human against two configurable agents;
- two to four humans in local pass-and-play;
- legal-move highlighting, penalties, locking, scoring, and game termination;
- a provisional strength estimate based on per-decision utility loss;
- deterministic engine seeds and state serialization.

### Durable human-game history

Every game containing a human player is synchronized to Neon Postgres. This
includes both trainer matches and two-to-four-player local iPad games. The
browser sends commands to a same-origin server route; the database credential
is available only to the server runtime.

The history model stores:

- one session record with the initial and latest complete `GameState`;
- every accepted human and agent `GameCommand`, in order;
- a reconstruction snapshot at game start, every 16 commands, and at game end;
- final scores, winners, crosses, penalties, locks, rounds, and assessment counts;
- the authenticated ChatGPT email/name when identity headers are available.

Anonymous/local play is still persisted. Each browser-created game receives a
random write token; only its SHA-256 hash is stored, and repeated sync requests
are idempotent on `(game_id, sequence)`. Failed requests retry with bounded
backoff, and page exit uses a best-effort final beacon.

Production requires a pooled Neon connection string in the server-only
`DATABASE_URL` environment variable. Never expose this value through a
`NEXT_PUBLIC_*` variable or commit it to an env file. Generate an additive
Postgres migration after schema changes with:

```bash
npm run db:generate
```

The checked-in migration creates `qwixx_game_sessions`, `qwixx_game_moves`,
and `qwixx_game_snapshots`. The batch simulator is intentionally not written
to this history database; the dataset contains human-involved games only.

### Bot policies and reproducible tournament

The trainer agents now default to `race-to-lock`, the strongest policy in the
seat-balanced 1–4 player benchmark. `heuristic-v2` remains the human
move-assessment reference and combines score gain, skipped opportunities,
lockability, colored follow-ups, opponent progress, penalties, and game-ending
locks. All research policies are selectable through `GameConfig.botStrategies`:

- `heuristic-v1`: the original one-step baseline;
- `heuristic-v2`: the phase-aware score and opponent heuristic;
- `race-to-lock`: an independent policy based on the published absorbing
  Markov-chain table for expected rolls to reach five marks.

Run the paired-seed, seat-swapped V2 versus Race-to-Lock tournament with:

```bash
npm run benchmark:bots -- --pairs=10000 --seed=334462
```

Run every mixed 2–4 player composition plus the matched-seed solo comparison:

```bash
npm run benchmark:constellations -- --games=2000 --seed=12587351
```

The head-to-head games use matched dice seeds with the strategies swapping
starting seats. The constellation benchmark rotates every policy through all
seat combinations. Reports include win share, average score, penalties, locks,
game endings, throughput, and score-difference confidence intervals.

### Stage-two online multiplayer

The rules engine contains no browser or React dependencies. An online room can
therefore store the canonical `GameState`, accept authenticated `GameCommand`
messages, call `applyCommand`, and broadcast the resulting state. The intended
stage-two pieces are:

1. authoritative room actor with optimistic command sequence numbers;
2. WebSocket or server-sent-event transport adapter;
3. private white-action submissions followed by a simultaneous reveal;
4. reconnect tokens and persisted room snapshots;
5. server-side clocks and anti-cheat validation.

The simultaneous white phase is already represented as `whitePending`, and
same-roll locks are accumulated in `pendingWhiteLocks` before the color phase.

## Python simulation

```bash
python -m pip install -e ./python
qwixx-sim --games 100000 --players 3 --skills 0.55,0.72,0.9 --seed 42
```

See `python/README.md` for the API. The vectorized simulator currently uses the
original score-and-gap baseline and returns terminal scores, winner masks,
rounds, penalties, marks, and lock ownership. Fixed seeds make experiments
reproducible.

On the provided runtime, a reference run of 100,000 three-player games completed
in 2.48 seconds (about 40,300 games/second). Throughput depends on CPU, NumPy
build, player count, and policy configuration; run the CLI locally for the
relevant benchmark.

## Tests

```bash
npm test
PYTHONPATH=python/src python -m unittest discover -s python/tests -v
```

## Rating interpretation

The in-game rating is a training signal, not a population-calibrated Elo. It
combines move quality against the built-in expert heuristic with score
differential and reports confidence from the number of observed decisions.
Use self-play or collected human games to fit a calibrated mapping before
making comparative claims about player populations.

Qwixx is a trademark of its respective owner. This independent implementation
does not include publisher artwork or score-sheet assets.
