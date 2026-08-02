# Human-strength calibration candidate v1

## Publication state

`human-strength-v1-candidate` is an offline, reproducible historical candidate.
It is not a published player rating. The live product now shows the explicitly
versioned and provisional `training-signal-v4`; this v1 method remains frozen
to legacy unversioned `training-signal-v1` assessments and never mixes in v2,
v3, or v4 Race-referenced move reviews.

The candidate stays disabled until every data gate and evaluation rule in this
document passes. An insufficient dataset produces a machine-readable
`insufficient_data` report rather than a fitted artifact.

## Target and supported cohort

The target is the human player's final-score margin against the mean score of
their bot opponents. The initial supported cohort contains only:

- completed, account-owned trainer games;
- one human against one, two, or three bots;
- beginner, standard, or expert difficulty;
- state version 1;
- `race-to-lock` opponents and `training-signal-v1` decisions;
- at least one assessed human decision.

Local-table games, incomplete or abandoned games, anonymous games, mixed bot
policies, incompatible versions, simulations, and test fixtures are excluded.
Local games have different participant and ownership semantics and are not
silently mixed into the trainer cohort.

## Minimum evidence gate

Before fitting or publishing, the extract must contain:

- at least 300 eligible completed trainer games;
- at least 30 distinct extract-local account groups;
- at least 60 games in the held-out validation split;
- at least 30 games in every bot-count/difficulty slice (nine slices).

These thresholds are a floor, not evidence that a candidate is automatically
good enough. They prevent the current private, single-account dataset from
being mistaken for a population calibration.

## Privacy-safe extraction

[`extract-v1.sql`](extract-v1.sql) returns only an extract-local account group,
completion date, cohort fields, compact outcome values, and aggregate decision
features. It never returns raw account identity, game IDs, names, email,
commands, snapshots, or complete state documents.

The account group exists only to prevent leakage. The analysis input validator
rejects undeclared fields, including a raw `owner_user_id`.

## Split and methods

Accounts are ordered by their first completion date. The latest 20% of account
groups form validation; all games from one account remain on one side of the
split. This is both an account holdout and a forward-in-time test.

The transparent baseline predicts the mean training-set score margin. The
candidate is ridge regression over:

- mean `training-signal-v1` decision quality;
- log assessed-decision count;
- blunder rate;
- bot count;
- beginner and expert indicators, with standard as the reference.

The model does not receive account identity or a per-account learned effect.
The random seed, ridge penalty, input hash, versions, and thresholds are stored
in every report.

## Evaluation and uncertainty

The report compares baseline and ridge validation MAE, RMSE, and an equal-count
calibration error. It repeats those metrics for every represented
bot-count/difficulty slice and bootstraps the ridge-versus-baseline MAE
improvement with a 95% interval.

A future publication decision requires all of the following:

1. the evidence gate passes;
2. ridge validation MAE is below the baseline MAE;
3. the 95% interval for MAE improvement is entirely above zero;
4. every supported slice is represented in validation;
5. no supported slice has MAE more than 10% worse than the baseline without an
   explicit scope restriction;
6. product wording, uncertainty bands, and retirement behavior are reviewed.

Until then, no model coefficients are used in a production request path.

## Reproduction

Run the candidate against a privacy-safe JSONL extract:

```bash
PYTHONPATH=python/src python -m qwixx_sim.calibration \
  --input path/to/calibration.jsonl \
  --output path/to/report.json \
  --seed 20260802
```

The synthetic fixture and tests exercise insufficient evidence, identity-field
rejection, account/time isolation, deterministic dataset hashing, baseline
comparison, slice metrics, repeatable uncertainty, and the separate
machine-readable publication gate. Reports declare coefficient feature order
so a future reviewed artifact can be consumed without an implicit schema.
