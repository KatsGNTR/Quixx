# Production operations

## Live topology

Last verified: 2026-08-22.

| Concern | Current production |
| --- | --- |
| Source | <https://github.com/KatsGNTR/Quixx>, public, `main` |
| Source protection | Required `Required checks`; current-base, linear-history, resolved-conversation enforcement |
| Application | <https://qwixx-strength-lab.sora-mastery.chatgpt.site> |
| Hosting | OpenAI Sites, private owner-only access |
| Sites project | `appgprj_6a6cf80de6388191b08cca056a9a8b15` |
| Saved Sites release | Version 26 (`prod-sites-v26`) |
| Database | Neon project `ancient-voice-54676683` |
| Production branch | `br-soft-poetry-ash31l78` |
| Neon plan and protection | Free; provider branch protection unavailable and disabled |
| Recovery history | Six hours (`history_retention_seconds = 21600`) |
| Database name | `neondb` |
| Region | AWS `eu-central-1` |

The production history schema includes migrations `0000`, `0001`, and `0002`
and is compatible with the deployed application.

## Secrets

- `DATABASE_URL` is stored as a Sites production secret.
- Local development may use the ignored root `.env`.
- `.env.example` contains placeholders only.
- The application does not need `NEON_API_KEY`.
- Never paste live credentials into source, documentation, issues, logs, or
  browser code.
- Treat any key pasted into a conversation as exposed and revoke/rotate it.
- Do not persist short-lived Sites source credentials in Git remotes or config.

## Continuous integration and source protection

`.github/workflows/ci.yml` runs on pull requests targeting `main`, pushes to
`main`, and manual dispatches. Its single stable `Required checks` context:

- installs locked npm dependencies with an npm cache;
- runs TypeScript engine and history tests;
- builds and validates the Sites worker artifact;
- renders the production worker HTML tests;
- validates every tracked Markdown path and documentation placement;
- checks changed lines with `git diff --check`;
- installs the Python simulator with a pip cache and runs its unit tests without
  creating bytecode files.

The `main` protection rule requires that context against the current base,
applies to administrators, requires linear history and resolved conversations,
and disables force-pushes and branch deletion. It does not require an approval
because the repository currently has one maintainer. Short feature branches
and pull requests remain the normal path.

Emergency direct push is intentionally unavailable while protection is active.
If GitHub Actions itself prevents an urgent repair, the owner must record the
incident, temporarily change only the blocking protection field, push the
smallest verified repair, restore the rule immediately, and attach the local
verification to the incident record.

## Release workflow

### Application-only release

1. Confirm the intended diff and a clean understanding of user changes.
2. Run the relevant tests, `npm run check:docs`, and `git diff --check`.
3. Open a short-lived pull request and wait for `Required checks` to pass.
4. Merge the exact validated source to GitHub with linear history.
5. Build the Sites artifact from that source.
6. Validate the worker entry point and hosting manifest.
7. Save a new Sites version linked to the pushed source commit.
8. Deploy the saved version using the existing private access policy.
9. Wait for a successful production deployment.
10. Open the live URL and run scoped smoke checks.
11. Create the matching `prod-sites-v<version>` Git tag and GitHub release with
    the source commit, migration set, CI run, and verification result.

### Schema plus application release

Follow the application workflow with these additional gates:

1. Generate and review the checked-in Drizzle migration.
2. Create a temporary Neon branch from production.
3. Apply and verify the migration there.
4. Exercise application write and retry behavior against the temporary branch.
5. Obtain explicit approval before production mutation.
6. Apply the exact verified migration to production.
7. Run read-only production catalog checks.
8. Deploy application code only after the schema is compatible.

Detailed schema steps are in [`DATABASE.md`](DATABASE.md).

## Production smoke test

For a persistence release:

1. Verify the live root route is healthy.
2. Complete or synthetically exercise one trainer game.
3. Complete or synthetically exercise one two-human local game.
4. Confirm one ordered move stream per game.
5. Confirm sequence-zero and completion snapshots.
6. Confirm final statistics.
7. Retry a batch and verify no duplicate moves.
8. Attempt an update with the wrong game write token and expect rejection.
9. Verify signed-in attribution separately from anonymous-compatible behavior.
10. Verify owner-only history list/detail access, export headers, and replay
    compatibility for a completed synthetic game.
11. Delete the synthetic game through the owner API and confirm cascading child
    removal; clean up any remaining synthetic sessions directly.

Do not fetch large state JSON during routine verification.

## Neon branch and recovery policy

The Neon organization is on the Free plan. Neon protected branches are a paid
feature, so production protection is intentionally unavailable and the
`production` branch remains `protected: false`. Re-evaluate this decision on a
plan upgrade and enable protection before expanding access to the database.

The project history window is six hours. No separate scheduled snapshot policy
is configured. Recovery therefore uses a new isolated branch from retained
history when possible, or a current child branch plus reset-from-parent for
schema and operational drills.

Temporary branch conventions:

| Purpose | Name | Maximum lifetime |
| --- | --- | --- |
| Migration | `migration-<ticket>-<date>` | 24 hours after verification |
| Preview or query test | `preview-<branch>-<date>` | 24 hours |
| Recovery drill | `ops-restore-drill-<date>` | Delete immediately after the drill |

Console-created temporary branches must use a one-day auto-delete setting.
API- or MCP-created branches do not receive an automatic expiry by default and
must be deleted explicitly in the same operational session.

On 2026-08-01, AP-04 migration branch `br-winter-field-asxt98ve` inherited the
23-session production baseline. Migration `0002_nasty_lenny_balinger.sql`
produced only the intended owner column, composite cursor index, and rate-limit
table. Synthetic two-owner pagination, direct isolation, rate limiting, foreign
delete denial, and cascading deletion passed. The branch was deleted afterward.

On 2026-08-01, recovery branch `br-summer-lake-asi97qoc` was created from
production. It inherited 3 Qwixx tables, 6 sessions, 118 moves, and 12
snapshots. A branch-only marker table was added, confirmed absent in production,
then removed by resetting the branch from its parent. Counts and schema matched
the baseline afterward, and the branch was deleted.

## Monitoring

Minimum operational signals:

- failed history API responses by status class;
- recent `in_progress` sessions with stale `updated_at`;
- completed sessions without final statistics;
- move-sequence gaps;
- database storage and transfer growth;
- Sites deployment failures;
- Neon connection or compute-resume errors.

Logs must not contain `DATABASE_URL`, management keys, raw game write tokens,
or complete state payloads.

Use compact metadata-only queries for routine health checks:

```sql
select id, mode, status, human_count, bot_count, latest_sequence,
       started_at, updated_at, completed_at
from qwixx_game_sessions
where status = 'in_progress'
  and updated_at < now() - interval '30 minutes'
order by updated_at
limit 100;

select id, mode, latest_sequence, completed_at
from qwixx_game_sessions
where status = 'completed'
  and final_stats is null
order by completed_at desc
limit 100;

with move_health as (
  select game_id, count(*) as move_count,
         min(sequence) as first_sequence,
         max(sequence) as last_sequence
  from qwixx_game_moves
  group by game_id
)
select game_id, move_count, first_sequence, last_sequence
from move_health
where first_sequence <> 1
   or move_count <> last_sequence
order by game_id
limit 100;
```

These queries deliberately omit `initial_state`, `latest_state`, snapshot
`state`, commands, identity fields, and token hashes. The 2026-08-01 baseline
found no missing final statistics and no move-sequence gaps. It found 4 stale
in-progress sessions and 3 zero-move sessions; AP-03 now handles them through
the lifecycle policy below.

### Session lifecycle maintenance

Maintenance runs opportunistically after a successful history sync and claims
at most one run per six-hour window.

| Session | Abandon threshold | Delete threshold |
| --- | --- | --- |
| Legacy zero-move | 24 hours inactive | Seven days after abandonment |
| Played unfinished | Seven days inactive | 30 days after abandonment |
| Completed | Not applicable | 24 months after completion |

Inspect only compact maintenance results:

```sql
select task, last_started_at, last_completed_at,
       last_abandoned_count, last_deleted_count
from qwixx_history_maintenance
where task = 'session_lifecycle';

select status, count(*)
from qwixx_game_sessions
group by status
order by status;
```

The API logs successful counts and failure class names. It never logs raw
state, commands, identity, credentials, or write tokens. A maintenance failure
does not turn an already successful game save into a user-visible failure.

The Sites worker-log review covered 19 recent events and found no database URL,
Neon key, write-token, or state-payload pattern. Review Neon compute, storage,
connections, and egress in the provider console at least monthly and after any
traffic change.

On 2026-08-02, a read-only incident inventory found 17 same-day trainer
sessions with internally consistent stored move counts: 2 completed sessions
and 15 unfinished sessions stopped exactly at the 64-command client batch
limit. Recent fallback writes returned HTTP 200 and worker logs contained no
error events. Version 20 fixed disposal after the first batch, but a follow-up
user test after its 11:29 CEST deployment produced no new trainer or local-game
rows. Production logs showed current browser GET traffic but no history-sync
POST, proving that the ordinary browser request path still did not reach the
worker. Version 21 therefore replaces the normal client transport with
same-origin XHR acknowledgements and mirrors each newly recorded command group
through the already proven beacon path. It has no schema or data mutation.
Historical unfinished or absent rows remain subject to the normal lifecycle
policy; missing browser-only commands cannot be reconstructed.

## Recovery

### Application rollback

Redeploy the most recent known-good saved Sites version. Confirm its schema
requirements remain compatible with production before rollback.

Sites version 25 is the immediate source-compatible rollback candidate for
version 26. It contains AP-07 through AP-09 but numbers trend points against the
global filtered game list rather than each participant's own completed-game
sequence. Its saved record retains a source commit plus a deployment archive.
Rollback validation does not mutate production: confirm the version record and
archive, compare its migration requirements, then deploy that saved version
only when an incident decision calls for rollback.

### Database recovery

Use Neon branch restore, point-in-time recovery, or a new recovery branch
according to the incident. Validate recovered data before changing the
application connection.

The isolated reset-from-parent recovery drill has been rehearsed. A historical
point-in-time recovery is limited to the configured six-hour window and should
be exercised again after a plan or history-window change.

Release provenance is recorded in [`RELEASES.md`](RELEASES.md).

## Current operational gaps

- Neon provider-level branch protection is unavailable on the current Free
  plan; production remains unprotected until an upgrade.
- Historical point-in-time recovery has not been rehearsed beyond the current
  six-hour plan window.
- Account-level bulk export is not implemented; per-game export is available.
- Explicit resume of unfinished games remains separately unscheduled work.
- AP-05 calibration publication is data-gated: the private dataset remains far
  below the declared game/account/slice thresholds. Keep the product on the
  provisional `training-signal-v4`; the historical
  `human-strength-v1-candidate` remains disabled until its documented evidence
  and evaluation gates pass.

## Incident checklist

1. Identify whether impact is UI, Sites runtime, API, or Neon.
2. Stop further deployment or migration activity.
3. Preserve logs without copying secrets or large state payloads.
4. Check the latest Sites deployment and Neon branch state.
5. Prefer a reversible rollback or recovery branch.
6. Verify data integrity with compact catalog and sequence queries.
7. Record the incident and any changed decision in `docs/plan.md`.
