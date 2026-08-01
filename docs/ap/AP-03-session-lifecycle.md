# AP-03 — Session lifecycle and sync visibility

## Outcome

Reduce empty and abandoned game records, make save state understandable to the
player, and establish explicit lifecycle and retention behavior before a
history UI is exposed.

## Status

- Priority: P1
- State: Planned
- Product surface: History recorder, sync API, database maintenance, browser UI

## Context

The recorder currently sends an initial payload as soon as the browser game is
initialized. Opening the page or starting a new game can therefore create a
valid `in_progress` session with sequence zero even if the player never rolls.

Writes retry silently. The player has no visible indication of saving,
temporary failure, or successful completion. Persisted games also do not resume
after reload.

## Scope

### Session creation policy

- Defer durable session creation until the first accepted game command, unless
  product evidence supports retaining zero-move sessions.
- Preserve the true initial state in the first write.
- Prevent duplicate recorder creation during React development behavior or
  rapid game restarts.

### Lifecycle states

- Define semantics for `in_progress`, `completed`, and an abandoned/expired
  outcome.
- Define when a new game supersedes the previous local recorder.
- Define how page reload, navigation, and long inactivity affect status.
- Decide whether abandoned sessions are deleted, retained with a status, or
  retained for a limited period.

### Sync visibility

- Expose a small non-blocking state such as saving, saved, or retrying.
- Do not interrupt gameplay for transient failures.
- Provide a useful terminal message when persistence remains unavailable.
- Keep credentials, tokens, and technical error detail out of UI.

### Maintenance

- Add compact queries for stale in-progress sessions.
- Implement approved retention or status transition behavior.
- Make maintenance idempotent and narrowly scoped.
- Record counts and failures without selecting full state JSON.

### Resume boundary

- Decide whether game resume belongs here or AP-04.
- If resume is deferred, document that persistence is history-only.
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

## Open decisions

- Retention duration for completed games.
- Threshold and treatment for abandoned sessions.
- Whether a zero-move explicit local game should be retained.
- Whether resume ships in this package or AP-04.

## Dependencies

AP-02 monitoring and operational conventions. Its lifecycle and retention
decisions are prerequisites for AP-04.
