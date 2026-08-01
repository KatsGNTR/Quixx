# Production operations

## Live topology

Last verified: 2026-08-01.

| Concern | Current production |
| --- | --- |
| Source | <https://github.com/KatsGNTR/Quixx>, public, `main` |
| Application | <https://qwixx-strength-lab.sora-mastery.chatgpt.site> |
| Hosting | OpenAI Sites, private owner-only access |
| Sites project | `appgprj_6a6cf80de6388191b08cca056a9a8b15` |
| Saved Sites release | Version 13 |
| Database | Neon project `ancient-voice-54676683` |
| Production branch | `br-soft-poetry-ash31l78` |
| Database name | `neondb` |
| Region | AWS `eu-central-1` |

The production history schema is live and compatible with the deployed
application.

## Secrets

- `DATABASE_URL` is stored as a Sites production secret.
- Local development may use the ignored root `.env`.
- `.env.example` contains placeholders only.
- The application does not need `NEON_API_KEY`.
- Never paste live credentials into source, documentation, issues, logs, or
  browser code.
- Treat any key pasted into a conversation as exposed and revoke/rotate it.
- Do not persist short-lived Sites source credentials in Git remotes or config.

## Release workflow

### Application-only release

1. Confirm the intended diff and a clean understanding of user changes.
2. Run the relevant tests and `git diff --check`.
3. Commit and push the exact validated source to GitHub.
4. Build the Sites artifact from that source.
5. Validate the worker entry point and hosting manifest.
6. Save a new Sites version linked to the pushed source commit.
7. Deploy the saved version using the existing private access policy.
8. Wait for a successful production deployment.
9. Open the live URL and run scoped smoke checks.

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
10. Delete synthetic smoke sessions so analytics remain clean.

Do not fetch large state JSON during routine verification.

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

## Recovery

### Application rollback

Redeploy the most recent known-good saved Sites version. Confirm its schema
requirements remain compatible with production before rollback.

### Database recovery

Use Neon branch restore, point-in-time recovery, or a new recovery branch
according to the incident. Validate recovered data before changing the
application connection.

The restore workflow has not yet been rehearsed end-to-end. Formal recovery,
branch protection, monitoring, and CI work are specified in
[`ap/AP-02-operations-ci.md`](ap/AP-02-operations-ci.md).

## Current operational gaps

- The Neon production branch was not protected at the last verification.
- GitHub Actions CI and protected-branch requirements are not configured.
- No automated stale-session maintenance job exists.
- No user-facing sync health indicator exists.
- Restore and rollback drills are not yet scheduled.
- Retention and deletion policy is not yet implemented.

## Incident checklist

1. Identify whether impact is UI, Sites runtime, API, or Neon.
2. Stop further deployment or migration activity.
3. Preserve logs without copying secrets or large state payloads.
4. Check the latest Sites deployment and Neon branch state.
5. Prefer a reversible rollback or recovery branch.
6. Verify data integrity with compact catalog and sequence queries.
7. Record the incident and any changed decision in `docs/plan.md`.
