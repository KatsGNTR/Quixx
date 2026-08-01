# Codex handoff

## Snapshot

Qwixx Strength Lab is a complete playable browser game with an accepted tablet
UI, deterministic TypeScript rules, three bot policies, reproducible bot
benchmarks, a fast NumPy simulator, and a tested Neon persistence layer for all
human-involved games.

The current public site is
<https://qwixx-strength-lab.sora-mastery.chatgpt.site>. The intended GitHub
repository is <https://github.com/KatsGNTR/Quixx.git>; it was empty at handoff,
so the ZIP containing this document is the portable source of truth.

## What is complete

- Trainer: one human versus two configurable bots.
- Local multiplayer: two to four humans, including the accepted 2×2 iPad
  layout and manual dice roll flow.
- Full scoring, penalties, locking, end-game result animation, move guidance,
  and provisional strength assessment.
- Policies `heuristic-v1`, `heuristic-v2`, and `race-to-lock`.
- Seat-balanced/matched-seed benchmark scripts; Race-to-Lock won the evaluated
  constellations and is the trainer default.
- Browser history recorder, validated sync API, Neon/Drizzle schema, and an
  additive SQL migration.
- TypeScript, render, persistence, and Python simulator test coverage.

## Start from this ZIP

1. Extract it and open the `qwixx-strength-lab` directory in Codex.
2. Read `AGENTS.md` first; it records product constraints and verification
   gates.
3. Install and test:

   ```bash
   npm ci
   npm test
   PYTHONDONTWRITEBYTECODE=1 PYTHONPATH=python/src \
     python -m unittest discover -s python/tests -v
   ```

4. Fill `.env` with a **newly rotated** pooled Neon `DATABASE_URL` if local
   history persistence is required. The supplied `.env` contains placeholders
   only. The app does not need `NEON_API_KEY`.
5. Run `npm run dev` for local development.

Node.js 22.13 or newer is required. The Python simulator is optionally
installed with `python -m pip install -e ./python`.

## Security note

A Neon management token was pasted into the previous conversation. Treat it as
compromised: revoke/rotate it in Neon and do not reuse it. It is deliberately
absent from this repository and archive. If an administrative script later
needs a management key, insert a newly generated key only into the local,
ignored `.env`; the runtime game application needs only `DATABASE_URL`.

The browser never receives the database connection string. Human games call a
same-origin API, which uses a per-game random write token and stores only its
SHA-256 hash. Authenticated ChatGPT identity headers are recorded when present;
anonymous/local games are also supported.

## Pending production release

The persistence migration and code were verified, but intentionally not
released without explicit approval.

| Item | Value |
| --- | --- |
| Production Neon project | `ancient-voice-54676683` |
| Production branch | `br-soft-poetry-ash31l78` |
| Database | `neondb` |
| Migration | `drizzle/0000_smooth_sheva_callister.sql` |
| Tested temporary branch | `mcp-migration-2026-08-01T12-51-18` |
| Temporary branch ID | `br-autumn-silence-as89hr4t` |
| Migration record ID | `015f2199-fca8-4881-a7cc-fe8e159f5927` |
| Sites project | `appgprj_6a6cf80de6388191b08cca056a9a8b15` |
| Pre-doc source commit | `b90a49e` |

Verification on the temporary branch confirmed three tables, two foreign
keys, four secondary indexes, idempotent replay behavior, and rejection of a
mismatched write token. The production Sites runtime already has a pooled
`DATABASE_URL` secret. Production still needs, in this order and only after the
user approves it:

1. Apply the checked-in migration to the production branch.
2. Verify the three tables and indexes with read-only catalog queries.
3. Deploy/checkpoint the current application.
4. Complete one short trainer game and one local multiplayer game.
5. Verify ordered moves, snapshots, final stats, and owner/anonymous behavior.

## Recommended roadmap

### First: safely release persistence

Finish the pending migration/deploy/smoke-test sequence. Until then, the live
site should not be described as storing history in production.

### Second: usable player history

Add a minimal authenticated history page: recent games, score/penalty/lock
summary, replay timeline, and deletion/export controls. Define retention and
privacy behavior before exposing cross-device account history.

### Third: strength calibration

Use completed human games to validate decision-loss features and map the
provisional training signal to stable percentiles or bands. Keep bot-policy
strength and human-rating calibration as separate analyses.

### Fourth: online multiplayer

Build a server-authoritative room layer around the existing serializable engine:

- ordered commands with optimistic sequence checks;
- private white submissions and simultaneous reveal;
- reconnect tokens and room snapshots;
- server clocks and legal-command validation;
- WebSocket or SSE state broadcasts.

Do not couple this transport work to the accepted local-table UI. The local
mode must remain usable offline except for best-effort history synchronization.

## Reproducible research commands

```bash
npm run benchmark:bots -- --pairs=10000 --seed=334462
npm run benchmark:constellations -- --games=2000 --seed=12587351
```

The browser bot engine and Python vectorized simulator are complementary. The
Python implementation currently uses the original score-and-gap baseline; it
is not an exact port of the current TypeScript bot policies.
