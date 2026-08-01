# AP-02 — Production operations and CI

## Outcome

Turn the current manually verified release process into a repeatable,
observable, and protected production workflow with tested rollback and database
recovery procedures.

## Status

- Priority: P0
- State: Complete
- Completed: 2026-08-01
- Product surface: Repository, GitHub, OpenAI Sites, Neon

## Context

Before this package, the initial production migration and Sites deployment had
succeeded and the persistence path had passed smoke tests. Important safeguards
were still manual:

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

## Implementation record

- `.github/workflows/ci.yml` provides one stable required context covering the
  TypeScript/history suite, Sites build, rendered HTML, Python simulator,
  changed-line validation, and Markdown path checks with npm and pip caches.
- `scripts/check-markdown-links.mjs` validates local links and enforces the
  repository documentation placement rule.
- Shell release helpers retain executable Git modes so the Linux CI and Sites
  environments can enter the isolated runtime wrapper.
- GitHub `main` protection requires `Required checks`, a current base, linear
  history, and resolved conversations; it applies to the owner and blocks force
  pushes and deletion.
- Neon production remains unprotected because the organization is on the Free
  plan. The limitation, six-hour history window, branch naming, one-day maximum
  lifetime, and cleanup procedure are explicit.
- An isolated Neon reset-from-parent drill and compact production health queries
  were executed. The disposable branch was deleted.
- `docs/RELEASES.md` defines immutable Sites and GitHub provenance records.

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

- Runtime/repository CI passed in GitHub Actions run `30706504987`; a later
  documentation-only commit exercised the same pull-request gate.
- The manual `failure_drill` dispatch produced an intentional failed check and
  was followed by a successful normal dispatch; both are recorded in the
  `prod-sites-v15` GitHub release.
- Disposable Neon branch `br-summer-lake-asi97qoc` was created, changed only on
  that branch, reset from production, verified, and deleted.
- The restored branch returned to 3 Qwixx tables, 6 sessions, 118 moves, and 12
  snapshots; the branch-only marker was absent from production throughout.
- Sites version 14 retains its source record and 42-file deployable archive and
  is the immediate version-15 rollback candidate.
- Nineteen recent Sites worker-log events contained no recognized database URL,
  Neon key, write-token, or state-payload pattern.
- Production metadata checks found no completed sessions without final stats
  and no move-sequence gaps. Four stale sessions and three zero-move sessions
  remain explicitly assigned to AP-03.

## Risks

- Branch protection can block emergency fixes if owner recovery is unclear.
- Restore drills can become destructive if run against production instead of an
  isolated branch.
- Overly broad monitoring queries can increase database egress.
- CI environment differences can hide platform-specific build behavior.

## Dependencies

The current production release and access to GitHub, Sites, and Neon. AP-03
should build on the resulting monitoring and maintenance conventions.
