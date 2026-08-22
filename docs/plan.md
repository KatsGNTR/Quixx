# Product and engineering plan

This document is the single overview for future work and accepted decisions.
Detailed scope, acceptance criteria, and verification live in one file per work
package under `docs/ap/`.

Last consolidated: 2026-08-22.

## Current baseline

The following foundation is complete:

- playable standard-Qwixx browser trainer;
- local pass-and-play for two to four humans;
- accepted full-screen iPad table mode;
- deterministic and serializable TypeScript engine;
- three selectable bot policies and reproducible benchmarks;
- provisional in-game strength feedback;
- selectable trainer composition with one to three bots;
- responsive browser layout with a compact action/player rail and secondary
  analysis row;
- high-throughput Python simulator;
- production Neon history for human-involved games;
- deferred first-command persistence, visible sync health, and automated
  session lifecycle maintenance;
- complete background draining of replaced history recorders across bounded
  batches;
- authenticated completed-game history, deterministic replay, versioned
  per-game export, and cascading owner deletion;
- automatic canonical passes for unavailable human actions with sequential
  `Skipped`/`Wasted` feedback;
- private filterable score trends with one observed point per completed game,
  a participant-local least-squares trend, and neutral comparison metrics;
- seeded random starting seats for live trainer and local setup;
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
| 4 | [AP-04 History, replay, and privacy](ap/AP-04-history-replay-privacy.md) | P1 | Complete | AP-03 lifecycle rules |
| 5 | [AP-07 Automatic turn resolution](ap/AP-07-automatic-turn-resolution.md) | P0 | Complete | Deterministic command flow |
| 6 | [AP-08 History score trends](ap/AP-08-history-score-trends.md) | P1 | Complete | AP-04 owner-scoped summaries |
| 7 | [AP-09 Random starting seat](ap/AP-09-random-starting-seat.md) | P1 | Complete | Seeded game creation |
| 8 | [AP-05 Strength calibration](ap/AP-05-strength-calibration.md) | P2 | In progress — data gate | Sufficient completed trainer games and accounts |
| 9 | [AP-06 Online multiplayer](ap/AP-06-online-multiplayer.md) | P3 | Later | Stable engine, identity, and operations |

AP-01 through AP-04 and the pulled-forward AP-07 through AP-09 are complete.
AP-05 has its reproducible analysis and product foundation, but publication
remains blocked by the declared data gate.

## Dependency view

```mermaid
flowchart LR
    AP01["AP-01 Desktop layout"]
    AP02["AP-02 Operations and CI"]
    AP03["AP-03 Session lifecycle"]
    AP04["AP-04 History and replay"]
    AP07["AP-07 Automatic turn resolution"]
    AP08["AP-08 History score trends"]
    AP09["AP-09 Random starting seat"]
    AP05["AP-05 Strength calibration"]
    AP06["AP-06 Online multiplayer"]

    AP02 --> AP03
    AP03 --> AP04
    AP04 --> AP08
    AP07 --> AP09
    AP04 --> AP05
    AP02 --> AP06
    AP03 --> AP06
```

AP-01 is intentionally independent of database work.

AP-07 is implemented before AP-08 and AP-09 so the new automatic command trace
is stable before opening-seat behavior can hand control between bots and
humans. AP-08 remains schema-free and reads only compact completed summaries.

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
- Status: Superseded by D-031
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
- Status: Accepted; implementation updated by D-033
- Decision: Do not describe the current strength value as population-calibrated
  Elo or a stable percentile.
- Reason: Neither the historical expert-policy decision loss nor the current
  Race-shadow score ratio is fitted to a human population.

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
- Status: Superseded by D-025
- Decision: AP-03 persistence remains history-only. Reload never silently
  replaces an active local game with a stored one; explicit resume UX and
  compatibility behavior belong to AP-04.
- Reason: Silent restoration can conflict with deliberate new-game intent and
  needs the ownership and replay rules of AP-04.

### D-020 — Stable Sites identity owns account history

- Date: 2026-08-01
- Status: Accepted
- Decision: Use the trusted `oai-authenticated-user-id` as the durable owner
  key. Email and display name are metadata only. Older signed-in rows with a
  trusted matching email are linked once to the stable ID.
- Reason: Stable server-provided identity prevents caller-selected ownership
  and preserves access to pre-AP-04 signed-in games.

### D-021 — Local host ownership and anonymous isolation

- Date: 2026-08-01
- Status: Accepted
- Decision: A local table game belongs to the signed-in host present on the
  first durable write. Anonymous games remain outside account history and are
  not implicitly claimed by a later sign-in.
- Reason: One browser cannot establish separate participant accounts, and a
  silent claim would weaken consent and ownership semantics.

### D-022 — Narrow owner-scoped history access

- Date: 2026-08-01
- Status: Accepted
- Decision: History lists use cursor pagination and compact summary fields.
  Detail, export, and deletion always include the authenticated owner in the
  database predicate, are rate-limited, and return the same not-found response
  for absent and foreign games.
- Reason: Minimize database egress and prevent cross-account enumeration.

### D-023 — Versioned replay and per-game portability

- Date: 2026-08-01
- Status: Accepted
- Decision: Replay supports game-state versions 1, 2, 3, and 4 and re-applies their
  canonical commands through the shared engine with version-specific semantics.
  A snapshot is usable only after matching the authoritative command-derived
  state. Per-game export version 1 contains metadata, initial state, and ordered
  commands, but no account identity, token, or cache state.
- Reason: Replay remains deterministic and exports remain independently useful
  without leaking operational or personal metadata.

### D-024 — Complete deletion without a durable deletion audit

- Date: 2026-08-01
- Status: Accepted
- Decision: Owner deletion removes the session and cascading move/snapshot
  rows. Logs contain only aggregate child counts; no persistent deletion audit
  retains the game ID, identity, or content.
- Reason: The database constraints verify completeness while data minimization
  outweighs a permanent per-game deletion trail at the current product scale.

### D-025 — Resume is separate from replay

- Date: 2026-08-01
- Status: Accepted
- Decision: AP-04 exposes completed-game replay only. Explicit resume of
  unfinished games remains a later, separately specified package; reload still
  never silently replaces the current game.
- Reason: Resuming mutable sessions has conflict and intent semantics that are
  distinct from read-only deterministic replay.

### D-026 — Retryable saves are delayed, not terminally unavailable

- Date: 2026-08-01
- Status: Accepted
- Decision: After repeated client sync failures, label the state `Save delayed`
  while bounded background retries continue. Retry immediately when the browser
  comes back online or the page becomes visible, and restore `Saved` after a
  successful response.
- Reason: `Save unavailable` implied permanent data loss even when a request had
  already reached production or was still recoverable through idempotent retry.

### D-027 — Trainer bot count is a first-class cohort control

- Date: 2026-08-02
- Status: Accepted
- Decision: Trainer setup supports one human against one, two, or three bots.
  Bot count and difficulty are selected independently and remain recorded in
  the existing session metadata.
- Reason: Players need control over table pressure, while AP-05 must measure
  bot-count and difficulty cohorts rather than treating them as equivalent.

### D-028 — Human calibration fails closed behind an evidence gate

- Date: 2026-08-02
- Status: Partially superseded by D-033; candidate gates remain accepted
- Decision: Keep `training-signal-v1` provisional. Fit
  `human-strength-v1-candidate` only with at least 300 eligible completed
  trainer games, 30 account groups, 60 held-out games, and 30 games in every
  bot-count/difficulty slice. Hold out the latest 20% of accounts by first game,
  compare ridge regression with a mean baseline, and require a wholly positive
  95% MAE-improvement interval before publication review.
- Reason: The current single-account dataset cannot support population claims;
  an explicit no-model result is safer than false precision.

### D-029 — Replaced recorders drain before disposal

- Date: 2026-08-02
- Status: Superseded by D-030
- Decision: Normal incremental saves use ordinary same-origin fetches. Starting
  a new game retires the previous recorder without cancelling its work; it
  continues retrying and drains every ordered 64-command batch before disposal.
  `sendBeacon` remains a page-navigation fallback only.
- Reason: Production evidence showed that page-exit fallback preserved exactly
  the first 64 commands of longer games while the browser displayed a delayed
  save. Disposing immediately after one fallback batch truncated history.

### D-030 — History uses acknowledged XHR plus an immediate beacon safety copy

- Date: 2026-08-02
- Status: Accepted
- Decision: Normal incremental saves use same-origin XHR with a 30-second
  timeout and an HTTP acknowledgement. Each newly recorded command group is
  also mirrored once through `sendBeacon`; replacement and page exit repeat a
  final pending safety batch. Only XHR acknowledgement advances the client
  queue or produces the visible saved state. Server idempotency absorbs
  duplicate delivery.
- Reason: The production test after version 20 created no new rows. Worker logs
  showed the current browser reaching the application but no sync POST, so
  complete background draining alone could not repair the failing ordinary
  request channel. The dual path keeps truthful UI acknowledgement while using
  the independently observed working beacon channel as a data-safety layer.

### D-031 — Live strength is an uncapped Race-bot score ratio

- Date: 2026-08-02
- Status: Superseded by D-032; Race move-review semantics remain accepted
- Decision: `training-signal-v2` divides the viewed human's current score by
  the mean current score of the Race-to-Lock bots in the same trainer game.
  The percentage is not capped at 100%, both point values are shown, and no
  ratio is emitted without a positive Race denominator. Human move review also
  uses Race-to-Lock. New assessment entries record the reference strategy and
  signal version in new game-state version-2 games; version-1 replay preserves
  the original heuristic reference and exact unversioned entry shape.
- Reason: A direct score comparison is easier to understand than a bounded
  average decision-quality percentage and lets a player visibly outperform the
  reference. Explicit versioning prevents the new Race reference from being
  silently mixed into the historical heuristic-v2 calibration candidate.

### D-032 — Live strength uses a counterfactual Race shadow

- Date: 2026-08-02
- Status: Superseded by D-033
- Decision: `training-signal-v3` compares the viewed human's current score with
  an Expert Race-to-Lock shadow occupying that human's seat in a parallel game.
  The shadow starts from the same deterministic seed and seat order, keeps the
  same opponent policies and difficulty, chooses every command independently,
  and never affects the live table. The displayed ratio is human score divided
  by shadow score, is uncapped, and remains unavailable until the shadow score
  is positive. If the live game ends first, the shadow completes before the
  final comparison. New games use outer state version 3 with a non-recursive
  version-2 shadow state; replay preserves versions 1 and 2 unchanged.
- Reason: Comparing with real opponents does not answer how the reference policy
  would have performed in the player's place. A synchronized counterfactual
  table provides that direct, reproducible comparison while versioning prevents
  semantic drift in stored games.

### D-033 — Live performance uses a fixed-table Race Seat Shadow

- Date: 2026-08-02
- Status: Accepted
- Decision: `training-signal-v4` gives an Expert Race-to-Lock Seat Shadow every
  decision opportunity from the human's exact live-game timeline. Dice,
  opponent actions, shared locks, active-seat order, and game end remain the
  authoritative observed environment. Only the shadow's private score sheet,
  active-turn mark flag, penalties, and terminal flag diverge; it never
  re-simulates opponents or changes the table. The UI shows both scores, their
  signed point difference, and the uncapped human-to-shadow ratio when the
  denominator is positive. A private terminal state freezes the shadow early.
  New games use state version 4; versions 1 through 3 replay with their original
  behavior, including the historical version-3 full parallel table.
- Reason: The full-table counterfactual answers how the entire table might have
  changed, not how Race-to-Lock would have scored from the player's observed
  opportunities. A fixed environment isolates the seat policy, avoids
  re-running opponents that do not strategically respond to it, and produces a
  clearer paired benchmark without rewriting stored version-3 history.

### D-034 — Unavailable human actions are canonical automatic passes

- Date: 2026-08-22
- Status: Superseded by D-039
- Decision: When a pending human white or colored action has no legal mark,
  apply the existing `pass` command automatically and persist it in sequence.
  Show `Skipped` unless the colored pass applies the active player's standard
  no-mark penalty, in which case show `Fail`.
- Reason: A pass with no alternative is not a decision, while retaining the
  canonical command keeps replay, persistence, assessment, and rules on one
  deterministic path.

### D-035 — Private history trends use bounded final summaries

- Date: 2026-08-22
- Status: Accepted
- Decision: The score chart reads only compact participant scores and game
  metadata from the newest 500 owner-scoped completed summaries. Filtering is
  client-side by participant name, trainer/local mode, and total player count.
- Reason: The existing final summary is sufficient for the requested chart;
  selecting commands or state would increase egress and privacy exposure
  without improving the result.

### D-036 — Live starting seats are random but replay remains deterministic

- Date: 2026-08-22
- Status: Accepted
- Decision: Setup-started trainer and local games opt into a seeded first-seat
  draw. The chosen active index and advanced RNG state are part of the initial
  state. Tests, simulations, and benchmarks remain seat-zero by default unless
  they opt in explicitly.
- Reason: Live players should not always open, while deterministic opt-in state
  preserves reproducibility and avoids silently shifting research baselines.

### D-037 — Trend x-axis counts games per participant

- Date: 2026-08-22
- Status: Superseded by D-038
- Decision: Each History trend line uses the participant's own chronological
  completed-game count. Every matching completed game contributes exactly one
  adjacent point; selecting a name hides other participant series.
- Reason: The chart is meant to show a player's score progression from their
  game 1 to game 2 and onward. A global table-game index creates misleading
  gaps whenever that participant did not appear in another stored game.

### D-038 — Score trends separate observations from estimates

- Date: 2026-08-22
- Status: Accepted
- Decision: Each participant keeps one observed dot per chronological completed
  game, but raw observations are not connected. With at least two games the UI
  draws an ordinary least-squares score regression against that participant's
  game number. Selecting one participant also shows average score, regression
  slope, actual versus neutral expected win rate, and actual versus neutral
  expected rank. The expected baselines are averaged per game as `1 / table
  size` for wins and `(table size + 1) / 2` for rank. Tied winners split one win
  equally and tied ranks use the average occupied position.
- Reason: Raw connectors can imply meaningful movement between sparse game
  observations. A regression line answers the trend question directly, while
  explicit neutral baselines make mixed table sizes comparable without
  claiming a population rating or opponent-strength model.

### D-039 — Full-screen game feedback is serialized

- Date: 2026-08-22
- Status: Accepted
- Decision: Keep the canonical automatic-pass and penalty behavior from D-034,
  but present a penalty-bearing automatic pass as `Wasted` rather than `Fail`.
  Show each `Skipped` or `Wasted` notice for 1.6 seconds. Automatic-turn notices
  have presentation priority; active-player and winner overlays mount only
  after the notice queue is empty, so their own animations begin afterward.
- Reason: Concurrent full-screen overlays obscure one another and allow the
  winner ceremony to expire behind a turn notice. A presentation-only sequence
  preserves deterministic game and persistence timing while making every
  state change legible.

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
