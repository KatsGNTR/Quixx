# AP-02 — Production operations and CI

## Outcome

Turn the current manually verified release process into a repeatable,
observable, and protected production workflow with tested rollback and database
recovery procedures.

## Status

- Priority: P0
- State: Planned
- Product surface: Repository, GitHub, OpenAI Sites, Neon

## Context

The initial production migration and Sites deployment succeeded, and the
persistence path passed smoke tests. Important safeguards remain manual:

- no GitHub Actions validation;
- no required branch checks;
- Neon production branch protection was not enabled at last verification;
- no practiced restore drill;
- no automated production health or stale-session reporting.

## Scope

### Continuous integration

- Run TypeScript engine/history tests.
- Build and validate the Sites artifact.
- Run Python simulator tests without bytecode artifacts.
- Run `git diff --check` and a Markdown link/path check.
- Cache dependencies without committing build output.

### Repository protection

- Add required checks for changes targeting `main`.
- Prefer short feature branches and reviewed pull requests after the initial
  bootstrap.
- Document emergency direct-push behavior if it remains allowed.

### Neon protection and recovery

- Enable production branch protection when supported by the current plan.
- Define branch naming and expiration for migration and preview branches.
- Record the configured history window and snapshot policy.
- Practice recovery into a separate branch.
- Document validation and application cutover without exposing credentials.

### Observability

- Define compact health queries for failed or stale sessions.
- Monitor completed sessions without final statistics and move-sequence gaps.
- Review Neon compute, storage, connection, and egress signals.
- Review Sites deployment and API error signals.
- Keep state JSON, identity, and write tokens out of logs.

### Release records

- Record production version, source commit, migration set, and verification
  result for every release.
- Keep current operational state synchronized in `AGENTS.md` and
  `docs/OPERATIONS.md`.

## Out of scope

- User-facing history UI.
- Session retention policy implementation.
- Changing hosting or database providers.
- Application feature work.

## Acceptance criteria

- A pull request runs all required TypeScript, build, Python, diff, and
  documentation checks.
- The default branch cannot merge a failing required check.
- Production Neon protection state is documented and intentionally configured.
- A temporary branch cleanup policy exists.
- A restore into an isolated branch has been executed and verified.
- A previous Sites version can be redeployed using the runbook.
- Production health queries avoid large JSON fields and credentials.
- Each production release has a compact recorded provenance entry.

## Verification

- Trigger CI on a documentation-only change and a runtime change.
- Demonstrate a controlled failing check.
- Create and expire a disposable Neon branch.
- Perform a non-production restore drill.
- Redeploy or validate redeployability of a known-good Sites version.
- Review logs for secret and payload leakage.

## Risks

- Branch protection can block emergency fixes if owner recovery is unclear.
- Restore drills can become destructive if run against production instead of an
  isolated branch.
- Overly broad monitoring queries can increase database egress.
- CI environment differences can hide platform-specific build behavior.

## Dependencies

The current production release and access to GitHub, Sites, and Neon. AP-03
should build on the resulting monitoring and maintenance conventions.
