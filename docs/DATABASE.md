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
| Migration | `drizzle/0000_smooth_sheva_callister.sql` |
| Runtime secret | Server-only pooled `DATABASE_URL` in Sites |

The migration is applied in production. Post-release verification confirmed
three Qwixx tables, two foreign keys, the expected primary and secondary
indexes, ordered writes, snapshots, final summaries, idempotent retry, and
write-token rejection. Synthetic smoke records were deleted afterward.

## Schema

| Table | Key | Contents |
| --- | --- | --- |
| `qwixx_game_sessions` | `id` | Mode, status, counts, optional owner, initial/latest state, final summary, timestamps |
| `qwixx_game_moves` | `(game_id, sequence)` | Every ordered human or bot command and actor metadata |
| `qwixx_game_snapshots` | `(game_id, sequence)` | Initial, periodic, and completion replay states |

Moves and snapshots reference their session with `ON DELETE CASCADE`.
Secondary indexes support owner history, mode/time reporting, abandoned-session
maintenance, and actor analysis.

## Write lifecycle

The browser creates a `GameHistoryRecorder` when the game surface initializes
and again when a new game starts.

1. The initial payload creates the session and sequence-zero snapshot.
2. Accepted engine commands receive monotonically increasing sequence numbers.
3. Human and bot commands are sent in ordered batches of at most 64.
4. The latest complete state accompanies every batch.
5. Sequence multiples of 16 and the terminal state include a replay snapshot.
6. A completed state updates status, completion time, and final summary.
7. Network failures retry with bounded backoff while the page is alive.
8. Page exit attempts one final best-effort beacon.

Current consequence: opening or restarting the browser game can create an
`in_progress` session with zero moves. Session lifecycle and cleanup are
specified in [`ap/AP-03-session-lifecycle.md`](ap/AP-03-session-lifecycle.md).

## Stored data

- complete initial and latest `GameState` JSON;
- every accepted `GameCommand`, including bot commands;
- sequence, actor kind and ID, phase, round, and client/server timestamps;
- periodic replay snapshots;
- mode, human/bot counts, difficulty, status, and state version;
- final scores, winners, crosses, penalties, locks, rounds, and assessment
  counts;
- authenticated Sites email/display name when trusted headers are present.

The database does not store the raw game write token, `DATABASE_URL`, a Neon
management key, dice animation state, or Python batch simulations.

## Identity and write authorization

- Signed-in Sites requests may attach the trusted user's email and display
  name to the session.
- Anonymous-compatible API writes remain supported for environments without
  identity headers.
- Every game receives a random 32-byte write token.
- Only its SHA-256 hash is stored.
- Updates to an existing game require the matching token.
- `(game_id, sequence)` makes retries idempotent.

This is game-scoped write authorization, not yet a complete account history
authorization model. Account-wide list, export, replay, and deletion endpoints
must enforce owner checks server-side. See
[`ap/AP-04-history-replay-privacy.md`](ap/AP-04-history-replay-privacy.md).

## Replay

To reconstruct a game:

1. Load the latest snapshot at or below the requested sequence.
2. Load later commands in ascending sequence order.
3. Apply each command through the deterministic engine.

The initial session state guarantees a replay starting point. Snapshots only
reduce replay work.

For list and aggregate views, select compact metadata or `final_stats`. Do not
fetch `initial_state`, `latest_state`, or snapshot JSON unless replay requires
them.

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
       latest_sequence, started_at, updated_at, completed_at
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

## Privacy and retention

Before exposing account history broadly, define and implement:

- a retention period for completed and abandoned games;
- per-owner list, export, replay, and deletion behavior;
- treatment of local-table participants whose game is attached to the host;
- deletion audit and support procedures;
- clear user-facing persistence language;
- monitoring that does not log credentials or raw game write tokens.

These decisions belong to AP-03 and AP-04 in [`plan.md`](plan.md).
