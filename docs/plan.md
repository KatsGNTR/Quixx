# Product and engineering plan

This document is the single overview for future work and accepted decisions.
Detailed scope, acceptance criteria, and verification live in one file per work
package under `docs/ap/`.

Last consolidated: 2026-08-01.

## Current baseline

The following foundation is complete:

- playable standard-Qwixx browser trainer;
- local pass-and-play for two to four humans;
- accepted full-screen iPad table mode;
- deterministic and serializable TypeScript engine;
- three selectable bot policies and reproducible benchmarks;
- provisional in-game strength feedback;
- responsive browser layout with a compact action/player rail and secondary
  analysis row;
- high-throughput Python simulator;
- production Neon history for human-involved games;
- deferred first-command persistence, visible sync health, and automated
  session lifecycle maintenance;
- OpenAI Sites production deployment;
- GitHub source repository;
- consolidated architecture, database, UI, operations, and planning
  documentation.

## Prioritized work packages

| Order | Package | Priority | Status | Main dependency |
| --- | --- | --- | --- | --- |
| 1 | [AP-01 Desktop browser layout](ap/AP-01-desktop-layout.md) | P0 | Complete | Current UI baseline |
| 2 | [AP-02 Production operations and CI](ap/AP-02-operations-ci.md) | P0 | Complete | Current production release |
| 3 | [AP-03 Session lifecycle and sync visibility](ap/AP-03-session-lifecycle.md) | P1 | Complete | AP-02 operational baseline |
| 4 | [AP-04 History, replay, and privacy](ap/AP-04-history-replay-privacy.md) | P1 | Planned | AP-03 lifecycle rules |
| 5 | [AP-05 Strength calibration](ap/AP-05-strength-calibration.md) | P2 | Planned | Sufficient completed human games |
| 6 | [AP-06 Online multiplayer](ap/AP-06-online-multiplayer.md) | P3 | Later | Stable engine, identity, and operations |

AP-01 through AP-03 are complete. AP-04 is the recommended next package.

## Dependency view

```mermaid
flowchart LR
    AP01["AP-01 Desktop layout"]
    AP02["AP-02 Operations and CI"]
    AP03["AP-03 Session lifecycle"]
    AP04["AP-04 History and replay"]
    AP05["AP-05 Strength calibration"]
    AP06["AP-06 Online multiplayer"]

    AP02 --> AP03
    AP03 --> AP04
    AP04 --> AP05
    AP02 --> AP06
    AP03 --> AP06
```

AP-01 is intentionally independent of database work.

## Decision log

Accepted decisions remain in force until deliberately replaced here. When a
decision changes, keep the old entry, mark it superseded, and add the new one.

### D-001 — Deterministic engine is authoritative

- Date: 2026-08-01
- Status: Accepted
- Decision: `lib/qwixx.ts` owns game rules and state transitions. React,
  persistence, and future networking call the engine rather than duplicating
  rules.
- Reason: Replay, tests, bot benchmarking, and online authority require one
  deterministic model.

### D-002 — Preserve standard rules and simultaneous white actions

- Date: 2026-08-01
- Status: Accepted
- Decision: Preserve standard Qwixx scoring, penalties, locks, end-game rules,
  simultaneous white choices, and active-player colored choices.
- Reason: Product behavior and tests already depend on these semantics.

### D-003 — Separate browser and iPad layout contracts

- Date: 2026-08-01
- Status: Accepted
- Decision: Desktop browser layout may evolve. The dedicated iPad table
  geometry, scorecard placement, central dice hub, and orientation behavior are
  preserved unless separately approved.
- Reason: The iPad surface is accepted and solves a different physical use
  case.

### D-004 — Desktop information hierarchy

- Date: 2026-08-01
- Status: Accepted
- Decision: The score sheet remains dominant. The right rail contains only the
  immediate action and player context. Strength feedback and recent activity
  move into a compact secondary row on large desktop screens.
- Reason: The current four-card vertical rail creates unnecessary page length.

### D-005 — Bot and assessment policy roles

- Date: 2026-08-01
- Status: Accepted
- Decision: `race-to-lock` is the trainer default. `heuristic-v2` remains the
  decision-quality reference until reproducible evidence justifies a change.
- Reason: Existing seat-balanced results support the trainer default, while
  assessment continuity matters for collected data.

### D-006 — Persist human-involved games only

- Date: 2026-08-01
- Status: Accepted
- Decision: Save trainer and local games with at least one human. Exclude
  Python simulations and bot-only research tournaments from production
  history.
- Reason: Keep the operational dataset focused and control storage and egress.

### D-007 — Ordered commands are replay truth

- Date: 2026-08-01
- Status: Accepted
- Decision: Initial state plus ordered `GameCommand` entries are the replay
  source of truth. Periodic states are optimization snapshots.
- Reason: Commands support deterministic replay and future server authority.

### D-008 — Game-scoped write token

- Date: 2026-08-01
- Status: Accepted
- Decision: Each browser game receives a random write token; only its SHA-256
  hash is stored. Sequence keys make retries idempotent.
- Reason: Prevent unrelated clients from appending to a guessed game ID without
  requiring full account authorization for every write.

### D-009 — Hosting and data topology

- Date: 2026-08-01
- Status: Accepted
- Decision: GitHub is the source repository, OpenAI Sites hosts the app and
  same-origin API, and Neon Postgres stores production history.
- Reason: This topology is deployed, verified, and fits the server-only
  credential boundary.

### D-010 — Safe production migrations

- Date: 2026-08-01
- Status: Accepted
- Decision: Test schema changes on a temporary Neon branch, verify them, obtain
  explicit approval, apply production schema first, then deploy dependent code.
- Reason: Keep schema and application releases reversible and compatible.

### D-011 — Privacy precedes account history

- Date: 2026-08-01
- Status: Accepted
- Decision: Define retention, owner authorization, export, deletion, and
  local-table participant treatment before exposing account-wide history.
- Reason: Stored identity and multi-person local games create product and
  privacy obligations.

### D-012 — Strength is provisional

- Date: 2026-08-01
- Status: Accepted
- Decision: Do not describe the current strength value as population-calibrated
  Elo or a stable percentile.
- Reason: It is currently based on expert-policy decision loss and limited
  outcome context, not a fitted human population.

### D-013 — Documentation structure

- Date: 2026-08-01
- Status: Accepted
- Decision: Keep only `README.md` and `AGENTS.md` outside `docs/`. Keep
  durable references, `plan.md`, and one full specification per work package
  under `docs/`. Repository documentation remains in English.
- Reason: Avoid stale handoffs and competing sources of truth.

### D-014 — No application management key

- Date: 2026-08-01
- Status: Accepted
- Decision: The application uses only server-side `DATABASE_URL`. Neon
  management credentials are limited to authenticated administrative tooling,
  never committed, and rotated when exposed.
- Reason: Minimize credential scope and client exposure.

### D-015 — Required CI protects `main`

- Date: 2026-08-01
- Status: Accepted
- Decision: Pull requests and `main` run one combined `Required checks` job.
  Branch protection requires that check against the current base, applies to
  the owner, requires linear history and resolved conversations, and blocks
  force-pushes and deletion.
- Reason: One stable required context keeps the release gate understandable
  while covering the TypeScript, Sites, Python, diff, and documentation checks.

### D-016 — Recovery under the current Neon plan

- Date: 2026-08-01
- Status: Accepted
- Decision: Until the Neon plan is upgraded, production remains unprotected at
  the provider level because protected branches are a paid feature. Use the
  configured six-hour history window, isolated recovery branches, and a strict
  one-day maximum lifetime for temporary branches.
- Reason: This records the real provider constraint without pretending a
  safeguard is enabled; GitHub protection and practiced isolated recovery
  reduce the remaining operational risk.

### D-017 — Persist from the first command

- Date: 2026-08-01
- Status: Accepted
- Decision: A trainer or local game creates durable history only with its first
  accepted command. That write includes the true initial state and sequence
  one; zero-move games are not retained.
- Reason: Loading, development remounts, and abandoned setup dialogs should
  not create misleading history records.

### D-018 — Session lifecycle and retention

- Date: 2026-08-01
- Status: Accepted
- Decision: Empty legacy sessions become `abandoned` after 24 hours and are
  deleted seven days later. Played unfinished sessions become `abandoned`
  after seven days and are deleted 30 days later. Completed sessions are
  retained for 24 months. Maintenance is idempotent, metadata-only, and runs
  at most once per six hours after successful sync traffic.
- Reason: The policy limits stale personal data and storage while retaining a
  useful recovery and debugging interval and enough completed-game evidence
  for later calibration.

### D-019 — Resume remains explicit future work

- Date: 2026-08-01
- Status: Accepted
- Decision: AP-03 persistence remains history-only. Reload never silently
  replaces an active local game with a stored one; explicit resume UX and
  compatibility behavior belong to AP-04.
- Reason: Silent restoration can conflict with deliberate new-game intent and
  needs the ownership and replay rules of AP-04.

## Planning rules

- Change a work package file when scope, acceptance criteria, dependencies, or
  risks change.
- Update this overview when package order or status changes.
- Record new cross-package decisions here.
- Keep implementation detail in the relevant AP file, not in this overview.
- Mark a package complete only after its acceptance criteria and verification
  are satisfied.
- Production mutation still requires explicit approval even when an AP is
  marked Ready.
