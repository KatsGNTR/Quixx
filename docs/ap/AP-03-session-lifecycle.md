# AP-03 — Session lifecycle and sync visibility

## Outcome

Reduce empty and abandoned game records, make save state understandable to the
player, and establish explicit lifecycle and retention behavior before a
history UI is exposed.

## Status

- Priority: P1
- State: Complete
- Product surface: History recorder, sync API, database maintenance, browser UI

## Context

Before AP-03, the recorder sent an initial payload as soon as the browser game
initialized. Opening the page or starting a new game could therefore create a
valid `in_progress` session with sequence zero even if the player never rolled.
Writes retried silently and the player had no visible save state. Persisted
games still do not resume after reload; that remains a separate boundary.

## Scope

### Session creation policy

- Defer durable session creation until the first accepted game command.
- Preserve the true initial state in the first write.
- Prevent duplicate recorder creation during React development behavior or
  rapid game restarts.

### Lifecycle states

- Use `in_progress` after the first command, `completed` after a terminal
  command, and `abandoned` after the maintenance threshold.
- Retire a recorder only after every pending command batch has drained in the
  background; every new game receives a separate ID, token, and sequence.
- Page exit sends only pending commands. Reload starts a new local game and
  does not silently restore history.
- Allow a matching late write to reactivate an abandoned game before deletion;
  never downgrade a completed game.

### Sync visibility

- Expose a small non-blocking state such as saving, saved, or retrying.
- Do not interrupt gameplay for transient failures.
- Describe repeated failures as a delayed save while background retries remain
  active; do not imply that a retryable write has been permanently lost.
- Keep credentials, tokens, and technical error detail out of UI.

### Maintenance

- Run maintenance at most once per six hours, opportunistically after a
  successful history sync.
- Mark zero-move legacy sessions abandoned after 24 hours and retain them for
  another seven days.
- Mark played `in_progress` sessions abandoned after seven days and retain
  them for another 30 days.
- Retain completed sessions for 24 months.
- Make maintenance idempotent and narrowly scoped.
- Record counts and failures without selecting full state JSON.

### Resume boundary

- Defer resume to AP-04; persistence remains history-only in AP-03.
- Do not silently restore a different game into an active local session.

## Out of scope

- Full account history and replay UI.
- Population strength calibration.
- Online room reconnect semantics.
- Broad analytics dashboards.

## Acceptance criteria

- Loading the game without a command does not create an unwanted production
  session under the accepted policy.
- The first command persists the original initial state and sequence one.
- Rapid restart does not mix commands between game IDs.
- Retry remains idempotent.
- The browser communicates save health without blocking play.
- Completed games always have completion time and final statistics.
- Approved abandoned-session behavior is automated and documented.
- Maintenance queries avoid large JSON values.
- Existing trainer and local persistence tests remain green.

## Verification

- Unit tests for zero-command, first-command, restart, retry, and completion
  flows.
- Browser test with a simulated transient API failure.
- Production-branch migration test when schema or status values change.
- Compact read-only verification of recent lifecycle states.
- Page-exit and reload checks.

## Risks

- Deferring the first write can lose games that never complete a command.
- A visible sync indicator can create anxiety if normal retries flicker.
- Automated cleanup can delete evidence needed for debugging or user history.
- Resume logic can conflict with explicit new-game intent.

## Accepted decisions

- A zero-move trainer or explicit local game is not retained.
- Empty legacy rows: abandoned after 24 hours, deleted seven days later.
- Played unfinished rows: abandoned after seven days, deleted 30 days later.
- Completed rows: deleted 24 months after completion.
- Resume remains in AP-04 and must require explicit player intent.

## Implementation and verification

- `GameHistoryRecorder` no longer sends an initialization-only request.
- The first accepted command includes the original initial state and sequence
  one.
- Recorder generations isolate rapid restarts and ignore stale status updates.
- The browser and iPad table surfaces show waiting, saving, saved, retrying,
  and long-delay states without exposing technical details.
- Persistent failures remain on bounded retry and become visibly delayed after
  five failed attempts. Returning online or bringing the page back into view
  triggers an immediate retry, and a successful response restores `Saved`.
- The browser action bar has responsive fit rules for the full local-game
  control set and introduces no horizontal overflow at the verified desktop,
  tablet, or mobile widths.
- Migration `0001_sour_silver_centurion.sql` adds lifecycle timestamps, the
  purge index, and a compact maintenance-run record.
- Unit coverage includes zero-command, first-command, restart, retry,
  persistent failure, delayed-save recovery, and completion-summary behavior.
- The migration and maintenance policy were verified on isolated Neon branch
  `migration-ap03-20260801`; branch-only fixtures confirmed both status
  transitions and purge counts.
- Production version 18 adds the delayed-save recovery hotfix and responsive
  action-bar fit rules without a schema change.
- Production version 20 removes page-exit `keepalive` from normal fetches and
  drains retired recorders across every 64-command batch. Regression coverage
  verifies a 130-command queue as `64 + 64 + 2` after immediate replacement.
- Follow-up production evidence showed that version 20 still emitted no normal
  sync POSTs for the user's browser. Version 21 changes acknowledged delivery
  to same-origin XHR and mirrors every newly recorded command group through a
  beacon safety path. Unit coverage verifies XHR method, headers, body, timeout,
  response status, and beacon payload while acknowledgement is pending.

## Dependencies

AP-02 monitoring and operational conventions. Its lifecycle and retention
decisions are prerequisites for AP-04.
