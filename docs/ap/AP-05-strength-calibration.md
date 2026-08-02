# AP-05 — Strength calibration

## Outcome

The Strength Lab turns completed human-game data into a reproducible,
versioned, and understandable strength estimate with honest uncertainty and
clear limits.

## Status

In progress — foundation complete and publication data-gated as of 2026-08-02.
The reproducible v1 candidate, privacy-safe extraction, tests, and product
fallback are implemented. The dated baseline had zero eligible completed
trainer games and the current private single-account data remains far below the
publication gates, so no calibration model is fitted or published.

## Context

The current `training-signal-v4` result is provisional. It is a transparent
current-score ratio against an Expert Race-to-Lock Seat Shadow using the
human's exact live-game timeline and a private score sheet, not an Elo rating,
and must not be presented as one. Bot policy
difficulty and measured human-game strength are separate concepts: changing a
bot can change the benchmark without changing the meaning of the player's
historical performance.

Calibration must avoid data leakage, unstable cohorts, and false precision.
Every published result needs a model/data version and a fallback for
insufficient evidence.

## Scope

### Measurement definition

- Define the exact outcome being estimated: for example performance band,
  percentile within a declared cohort, or calibrated expected score.
- Specify included modes, player counts, rule versions, completion states, and
  minimum sample requirements.
- Treat trainer bot count and difficulty as explicit cohort dimensions; trainer
  setup supports one to three bots.
- Keep bot-policy identifiers separate from player-strength versions.
- Define which game-derived features are permitted and why they are needed.
- Exclude direct personal identifiers and minimize database columns selected
  for analysis.

### Data quality and cohorts

- Exclude aborted, corrupt, incompatible, synthetic, and known test games.
- Detect duplicate or retried sessions according to the lifecycle decision.
- Define time windows and cohort boundaries so results have a stable meaning.
- Quantify missingness, mode imbalance, player-count imbalance, and repeated
  observations from the same account.
- Document how local table games, browser solo games, and any future online
  games differ in interpretation.

### Calibration method

- Establish a transparent baseline before considering a more complex model.
- Split training and validation data by account and time where practical to
  prevent the same player's adjacent games leaking across evaluation sets.
- Measure calibration error, stability, and uncertainty rather than reporting
  only a fit metric.
- Use sample thresholds and confidence/credible intervals to suppress false
  precision.
- Define a neutral “not enough data yet” result.

### Reproducible analysis

- Put extraction queries, feature construction, calibration code, fixtures, and
  evaluation reports under version control.
- Pin input schema, rule version, cohort window, random seed, and model
  parameters.
- Store a calibration version that can be attached to every displayed result.
- Make the analysis runnable against a non-production or privacy-safe extract
  before production access is considered.

### Product integration

- Present a band or bounded estimate with sample size and uncertainty.
- Explain in plain language what the result measures and what it does not.
- Preserve the current provisional label until the acceptance criteria below
  are met.
- Define behavior when an old result references a retired calibration version.

## Out of scope

- Claiming an official Qwixx rating or Elo-equivalent system.
- Public leaderboards or competitive matchmaking.
- Changing bot behavior without a separate benchmark and policy version.
- Collecting new personal data solely to improve prediction.
- Real-time model training in the production request path.

## Acceptance criteria

- The target metric, cohort, eligible games, and minimum sample size are
  documented.
- Data extraction selects only required fields and excludes test, incomplete,
  and incompatible games.
- Training and evaluation avoid account/time leakage according to the chosen
  split.
- A simple baseline and the selected method are compared on held-out data.
- Calibration error, stability across relevant cohorts, and uncertainty are
  reported.
- The full analysis is reproducible from versioned code and declared inputs.
- Every displayed strength result includes or resolves to a calibration
  version.
- Users with insufficient data receive a clear fallback instead of an
  overconfident number.
- Bot policy strength is named and versioned separately from human performance
  calibration.
- Trainer setup allows one, two, or three bots and records the chosen count in
  the existing history metadata.

## Verification

1. Run the extraction against a privacy-safe dataset and audit selected columns.
2. Reproduce the feature table and model artifact twice from the same declared
   inputs and compare hashes or equivalent outputs.
3. Test leakage controls with multiple games from the same synthetic accounts.
4. Evaluate the baseline and selected method on a held-out time/account split.
5. Slice calibration and uncertainty by supported mode and player count.
6. Exercise UI states for insufficient data, supported results, and retired
   calibration versions.
7. Review user-facing wording for false precision and unsupported competitive
   claims.

## Delivered foundation

- `training-signal-v1` replaced the decorative four-digit live rating and is
  retained as the frozen input contract for `human-strength-v1-candidate`.
- `training-signal-v2` is retained as the version-2 historical direct-opponent
  comparison and is no longer the live product fallback.
- `training-signal-v3` is retained as the version-3 historical full-table
  counterfactual and is no longer the live product fallback.
- `training-signal-v4` shows the uncapped human-score to fixed-table Race
  Seat-Shadow score ratio, both point values, and their signed difference. It
  withholds the ratio without a positive shadow denominator.
- Human move review now ranks choices with Race-to-Lock and writes explicit
  `referenceStrategy` and `signalVersion` metadata. The v1 extraction excludes
  those v2 entries instead of mixing incompatible references.
- New games use game-state version 4 and store a compact private Seat-Shadow
  player state. The live command stream supplies identical dice, opponent
  actions, shared locks, and game end without re-simulating a second table.
  Version-1 through version-3 replay retain their historical semantics.
- Trainer setup independently selects one, two, or three bots plus agent
  difficulty. The engine already bounds games to four total players, and the
  existing `bot_count` history field needs no migration.
- [`../calibration/extract-v1.sql`](../calibration/extract-v1.sql) defines the
  privacy-safe trainer extract and rejects unsupported cohorts before output.
- [`../calibration/METHOD_V1.md`](../calibration/METHOD_V1.md) declares the
  target, nine bot-count/difficulty slices, account/time split, baseline, ridge
  candidate, evaluation metrics, uncertainty, and publication rules.
- `python/src/qwixx_sim/calibration.py` validates the narrow JSONL contract,
  hashes canonical input, fails closed on insufficient evidence, prevents
  account leakage, and produces deterministic baseline/candidate reports.
- Synthetic fixtures and tests cover identity-field rejection, the production
  gate, account isolation, deterministic input order, slice evaluation, and
  reproducible bootstrap uncertainty.
- [`../calibration/BASELINE_2026-08-02.md`](../calibration/BASELINE_2026-08-02.md)
  records the compact production inventory and the failed publication gate.
- Production version 19 ships the honest provisional signal, selectable trainer
  bot count, and offline calibration foundation without a schema migration.
- Production version 22 ships the Race score comparison, game-state version 2,
  and backward-compatible version-1 replay without a database schema migration.
- Production version 23 corrects the reference to a deterministic Race shadow,
  adds game-state version 3, and retains version-1/version-2 replay without a
  database schema migration.
- Production version 24 replaces that full-table counterfactual with the
  fixed-table Race Seat Shadow, adds game-state version 4, and retains
  version-1 through version-3 replay without a database schema migration.

The publication gate is 300 eligible trainer games, 30 account groups, 60
held-out games, and 30 games in each of the nine supported slices. Even after
that gate passes, the candidate must beat the baseline with a wholly positive
95% MAE-improvement interval and avoid material slice regressions.

## Risks and mitigations

- **Too little representative data:** keep results provisional and use minimum
  evidence thresholds.
- **Data leakage:** split by account and time, and test the split explicitly.
- **Cohort drift:** version the cohort window and monitor calibration over time.
- **Bot changes shifting the benchmark:** keep bot-policy and calibration
  versions independent.
- **Misleading precision:** prefer bands and uncertainty over decorative exact
  numbers.
- **Privacy expansion:** minimize fields and complete the history/privacy work
  before broader analysis.

## Dependencies

- [AP-03: Session Lifecycle and Retention](AP-03-session-lifecycle.md)
- [AP-04: History, Replay, Export, and Privacy](AP-04-history-replay-privacy.md)
- A sufficiently large set of compatible, completed human games.
- Stable rule, engine, and bot-policy version identifiers.
