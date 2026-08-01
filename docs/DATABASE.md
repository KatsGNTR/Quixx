# Human-game history database

## Purpose and scope

Neon stores every trainer or local multiplayer game that contains at least one
human. It does not store high-volume Python simulations or TypeScript bot-only
research tournaments. This keeps the dataset focused on human play and avoids
unnecessary storage and network transfer.

## Schema

| Table | Key | Contents |
| --- | --- | --- |
| `qwixx_game_sessions` | `id` | Mode/status, player counts, optional owner, initial/latest state, final stats, timestamps |
| `qwixx_game_moves` | `(game_id, sequence)` | Every ordered human or bot command with actor, phase, round, and client time |
| `qwixx_game_snapshots` | `(game_id, sequence)` | Reconstruction state at start, every 16 commands, and completion |

Moves and snapshots reference the session with `ON DELETE CASCADE`. Secondary
indexes support owner history, mode/time reports, status maintenance, and actor
analysis. The checked-in additive migration is
`drizzle/0000_smooth_sheva_callister.sql`.

## What is saved

- complete initial and latest `GameState` JSON;
- every accepted `GameCommand`, including bot commands;
- command sequence, actor kind/ID, phase, round, and client/server timestamps;
- periodic replay snapshots;
- mode, human/bot counts, difficulty, status, and state version;
- final scores, winners, marks, penalties, locks, rounds, and assessment counts;
- authenticated ChatGPT email/display name when trusted headers are available.

The database does not store the raw write token, `DATABASE_URL`, a Neon API
key, dice animation state, or Python batch simulations.

## Identity and write authorization

Current identity is lightweight:

- If the hosting runtime supplies authenticated ChatGPT identity headers, the
  server records the owner email/name on the session.
- Anonymous trainer and same-device local games still persist.
- Each game receives a random 32-byte client write token. The server stores
  only its SHA-256 hash and requires a matching token for subsequent updates.
- `(game_id, sequence)` makes retrying a batch idempotent.

This prevents an unrelated browser from appending to a guessed game ID, but it
is not yet a full account/authorization system. Before adding an account-wide
history UI, define who can list, export, and delete games and how long identity
data is retained.

## Replay and analysis

To replay a game, load the latest snapshot at or below the desired sequence and
apply subsequent commands in ascending sequence order through `applyCommand`.
The initial state is always available on the session, so snapshots are an
optimization rather than a second source of truth.

For derived analytics, prefer the compact `final_stats` session JSON when the
full move stream is unnecessary. Select only required columns to avoid sending
large state JSON values from Neon.

## Environment

Local development reads the ignored root `.env`. Production uses the hosting
platform's encrypted server environment.

```dotenv
DATABASE_URL=postgresql://USER:PASSWORD@ENDPOINT-pooler.REGION.aws.neon.tech/neondb?sslmode=require
```

Use a pooled connection string for serverless workloads. Keep it server-only;
never prefix it with `NEXT_PUBLIC_`, embed it in browser code, or commit it.
`NEON_API_KEY` is not needed by the application. It is only an optional
administrative credential for tooling and should likewise remain local and
rotated if exposed.

## Migration workflow

1. Update `db/schema.ts`.
2. Generate and review an additive migration with `npm run db:generate`.
3. Apply it to a temporary Neon branch.
4. Run tests and exercise both first-write and retry paths.
5. Inspect tables, constraints, and indexes with read-only queries.
6. Obtain explicit approval before applying to production.
7. Deploy only after the production schema is compatible.
8. Run a human-game smoke test and verify stored rows.

The current migration passed step 5 on temporary branch
`br-autumn-silence-as89hr4t`; production application is still pending.

## Read-only verification queries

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
       latest_sequence, started_at, completed_at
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

Do not include `initial_state`, `latest_state`, or snapshot JSON in routine list
queries unless the replay actually needs them.

## Privacy and operations backlog

Before broad release of history features, add a documented retention period,
per-user export/deletion, deletion audit behavior, and a clear explanation for
local-table players whose moves are associated with the host's account. Monitor
failed syncs and database usage without logging credentials or raw write tokens.
