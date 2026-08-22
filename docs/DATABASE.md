# Human-game history database

## Purpose

Neon Postgres stores every trainer or local multiplayer game that contains at
least one human. It does not store Python simulations or bot-only research
tournaments. This keeps the production dataset focused on human play.

Production persistence has been active since 2026-08-01.

## Production state

| Item | Value |
| --- | --- |
| Neon project | `ancient-voice-54676683` |
| Production branch | `br-soft-poetry-ash31l78` (`production`) |
| Database | `neondb` |
| Region | AWS `eu-central-1` |
| Migrations | `0000_smooth_sheva_callister.sql`, `0001_sour_silver_centurion.sql`, `0002_nasty_lenny_balinger.sql` |
| Runtime secret | Server-only pooled `DATABASE_URL` in Sites |

The migrations are applied in production. Post-release verification confirmed
five Qwixx tables, two foreign keys, the expected primary and secondary
indexes, ordered writes, snapshots, final summaries, idempotent retry, and
write-token rejection. Synthetic smoke records were deleted afterward.

## Schema

| Table | Key | Contents |
| --- | --- | --- |
| `qwixx_game_sessions` | `id` | Mode, status, counts, stable optional owner, initial/latest state, final summary, timestamps |
| `qwixx_game_moves` | `(game_id, sequence)` | Every ordered human or bot command and actor metadata |
| `qwixx_game_snapshots` | `(game_id, sequence)` | Initial, periodic, and completion replay states |
| `qwixx_history_maintenance` | `task` | Last lifecycle attempt, completion, and compact transition/deletion counts |
| `qwixx_history_rate_limits` | `(owner_user_id, route_key)` | Fixed-window history request counters and timestamps |

Moves and snapshots reference their session with `ON DELETE CASCADE`.
Secondary indexes support stable-owner completed-history cursors, mode/time
reporting, abandoned-session maintenance, and actor analysis.

## Write lifecycle

The browser creates a `GameHistoryRecorder` when the game surface initializes
and again when a new game starts. Recorder creation itself performs no durable
write.

1. The first accepted command creates the session and sequence-zero snapshot
   while preserving the true initial state.
2. Accepted engine commands receive monotonically increasing sequence numbers
   beginning at one.
3. Human, bot, and canonical automatic-pass commands are sent in ordered
   batches of at most 64.
4. The latest complete state accompanies every batch.
5. Sequence multiples of 16 and the terminal state include a replay snapshot.
6. A completed state updates status, completion time, and final summary.
7. Each newly recorded command group receives one immediate best-effort beacon
   safety copy.
8. An acknowledged XHR queue retries network failures with bounded backoff
   while the page is alive; only its success produces the visible saved state.
9. Game replacement and page exit attempt one final best-effort beacon for the
   oldest pending batch.

Opening, development remounts, and zero-move restarts do not create a session.
Live setup creates the recorder from the randomized but deterministic initial
state before any bot-first opening advances. Rapid restarts retire the old
recorder and isolate the new game ID, write token, sequence, and visible sync
state.

## Lifecycle and retention

| State | Meaning | Transition or retention |
| --- | --- | --- |
| `in_progress` | At least one command saved; game is not terminal | Played rows become abandoned after seven inactive days |
| `completed` | Terminal state, completion time, and final statistics saved | Deleted 24 months after completion |
| `abandoned` | Unfinished game exceeded its inactivity threshold | Played rows deleted after 30 more days; empty legacy rows after seven |

Legacy zero-move rows become abandoned after 24 hours. A matching late write
may reactivate an abandoned row before deletion. A completed row is never
downgraded by an older or duplicate write.

After a successful history sync, the API opportunistically claims an
idempotent maintenance run at most once every six hours. The run uses indexed
metadata and records only transition/deletion counts. It does not select state,
snapshot, command, identity, or token values.

## Stored data

- complete initial and latest `GameState` JSON;
- every accepted `GameCommand`, including bot commands;
- sequence, actor kind and ID, phase, round, and client/server timestamps;
- periodic replay snapshots;
- mode, human/bot counts, difficulty, status, and state version;
- final scores, winners, crosses, penalties, locks, rounds, and assessment
  counts;
- authenticated Sites user ID plus email/display name metadata when trusted
  headers are present;
- fixed-window per-owner history route counters without request or game data.

The database does not store the raw game write token, `DATABASE_URL`, a Neon
management key, dice animation state, or Python batch simulations.

## Identity and write authorization

- Signed-in Sites requests attach the trusted stable user ID plus email/display
  metadata on the first durable write.
- Anonymous-compatible API writes remain supported for environments without
  identity headers.
- Every game receives a random 32-byte write token.
- Only its SHA-256 hash is stored.
- Updates to an existing game require the matching token.
- `(game_id, sequence)` makes retries idempotent.

Writes remain game-token scoped. Account history uses a separate authorization
boundary: every list, trend, detail, export, and delete operation derives the
stable owner from trusted Sites headers and includes it in the database
predicate.
Older trusted rows may be linked once by matching their stored trusted email;
new anonymous games are never claimed implicitly.

## Replay

To reconstruct a game:

1. Validate the state version and complete contiguous command stream.
2. Reconstruct authoritative states by applying commands through the engine.
3. Accept only snapshots that match the authoritative state at their sequence.
4. Seek from the nearest accepted snapshot and apply later commands in order.

The initial session state guarantees a replay starting point. Snapshots only
reduce replay work. State versions 1, 2, 3, and 4 are supported. Version 1 retains
the original heuristic move-review calculation and unversioned assessment
shape; version 2 retains Race-referenced move review and the direct real-bot
score ratio. Version-3 trainer games retain their version-2 full parallel
counterfactual table. New version-4 trainer games instead store a compact
Expert Race-to-Lock Seat Shadow containing only the private player state,
active-turn flag, and terminal flag; the authoritative outer command stream
provides its dice, opponent actions, shared locks, and game end. Mixed outer
state versions within a session payload are rejected, and version-specific
shadow policy, seat, and state-shape invariants are validated before writes.

For list and aggregate views, select compact metadata or `final_stats`. Do not
fetch `initial_state`, `latest_state`, or snapshot JSON unless replay requires
them.

The History score-trend query is capped at the newest 501 owner-scoped
completed sessions so it can report truncation and return at most 500. It
expands only mode, completion time, total player count, participant name/kind,
and final score from `final_stats`; commands, states, snapshots, owner metadata,
emails, and tokens are not selected. Regression, average score, neutral
table-size expectations, win share, and average rank are derived in the client
from those compact rows. This read path uses the existing schema.

## Calibration extraction

AP-05 uses [`calibration/extract-v1.sql`](calibration/extract-v1.sql) only when
the aggregate evidence gate warrants an analysis run. The query returns an
extract-local account group, completion date, trainer cohort fields, compact
score outcomes, and assessment aggregates. It does not return the raw owner,
game ID, names, email, commands, snapshots, or complete state documents.

The dated AP-05 baseline had no completed eligible trainer games, and no
calibration model artifact has been produced. The current private data remains
far below the publication gate. The existing schema already stores bot count,
difficulty, bot-policy metadata, and compatible state needed by the future
aggregate query. Signals v2 through v4 add assessment/reference data inside
versioned JSON and require no schema migration; the v1 extract remains limited
to state version 1 and excludes those newer entries.

## Environment

Local development reads the ignored root `.env`:

```dotenv
DATABASE_URL=postgresql://USER:PASSWORD@ENDPOINT-pooler.REGION.aws.neon.tech/neondb?sslmode=require
```

Use a pooled connection string for serverless application traffic. Keep it
server-only and never expose it through `NEXT_PUBLIC_*`. The application does
not use `NEON_API_KEY`.

Migrations and long-running administrative tasks should use an appropriate
direct administrative connection or the authenticated Neon management
workflow, not the application pool.

## Migration workflow

1. Update `db/schema.ts`.
2. Generate and review an additive migration with `npm run db:generate`.
3. Create a temporary Neon branch from production.
4. Apply the migration to the temporary branch.
5. Run tests and exercise first-write, retry, snapshot, and token-rejection
   paths.
6. Inspect tables, constraints, and indexes.
7. Obtain explicit production approval.
8. Apply the exact verified migration to production.
9. Re-run read-only catalog verification.
10. Deploy compatible application code.
11. Run trainer and local multiplayer smoke tests.
12. Verify and remove synthetic smoke records.

## Read-only operational queries

```sql
select table_name
from information_schema.tables
where table_schema = 'public'
  and table_name like 'qwixx_game_%'
order by table_name;

select indexname, tablename
from pg_indexes
where schemaname = 'public'
  and tablename like 'qwixx_game_%'
order by tablename, indexname;

select id, mode, status, human_count, bot_count,
       latest_sequence, started_at, updated_at, completed_at,
       abandoned_at, purge_after
from qwixx_game_sessions
order by started_at desc
limit 20;

select game_id, count(*) as move_count,
       min(sequence) as first_sequence,
       max(sequence) as last_sequence
from qwixx_game_moves
group by game_id
order by max(created_at) desc
limit 20;
```

Avoid routine selection of state or snapshot JSON.

## Privacy, export, deletion, and retention

Completed games remain for 24 months,
played unfinished games for at most about 37 inactive days, and legacy empty
rows for at most about eight days. A local table record belongs to the signed-in
host; other people at that table do not receive separate account copies.
Anonymous games do not appear in account history.

Per-game export version 1 contains public game metadata, the initial state, and
ordered commands needed for independent replay. It excludes owner identity,
write-token data, latest-state cache, and snapshots. Owner deletion removes the
session; foreign keys cascade to all moves and snapshots. No durable deletion
audit retains the deleted game or owner. Application logs use only generic
failure class names and aggregate deletion counts.
