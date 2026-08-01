# AP-05 — Strength calibration

## Outcome

The Strength Lab turns completed human-game data into a reproducible,
versioned, and understandable strength estimate with honest uncertainty and
clear limits.

## Status

Planned. Data collection can continue under the current provisional model, but
published calibration waits for enough privacy-reviewed, quality-controlled
games.

## Context

The current strength result is provisional. It is useful as an experimental
signal, but it is not an Elo rating and must not be presented as one. Bot policy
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
