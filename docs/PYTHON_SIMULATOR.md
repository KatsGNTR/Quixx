# Python simulator

The Python package provides a vectorized NumPy Qwixx simulator for fast batch
self-play and bootstrap analysis. It is a research surface, not the browser
game runtime.

## Install

```bash
python -m pip install -e ./python
```

## CLI

```bash
qwixx-sim --games 100000 --players 3 --skills 0.55,0.72,0.9 --seed 42
```

The CLI prints JSON containing configuration, throughput, win share, score
summaries, rounds, penalties, locks, and bootstrap intervals.

## Calibration candidate

AP-05 adds a separate offline command for the privacy-safe human-strength
candidate:

```bash
PYTHONPATH=python/src python -m qwixx_sim.calibration \
  --input path/to/calibration.jsonl \
  --output path/to/report.json \
  --seed 20260802
```

The command validates a narrow JSONL contract, hashes canonical input, applies
an account/time holdout, compares a mean baseline with ridge regression, and
fails closed when the evidence or publication gate does not pass. It never
writes to Neon or to the browser runtime. The declared cohort, features,
thresholds, and interpretation live in
[`calibration/METHOD_V1.md`](calibration/METHOD_V1.md).

## Python API

```python
from qwixx_sim import bootstrap_score_intervals, simulate_batch

result = simulate_batch(
    games=50_000,
    players=3,
    skills=[0.55, 0.72, 0.90],
    seed=42,
)
intervals = bootstrap_score_intervals(result.scores, samples=800, seed=7)
```

## Scope and interpretation

- Fixed seeds make runs reproducible.
- Throughput depends on CPU, NumPy build, player count, and configuration.
- The simulator currently uses the original score-and-gap baseline.
- It is not an exact port of `heuristic-v2` or `race-to-lock`.
- Simulator output is not written to the production Neon history database.
- Browser bot policy claims must come from the seat-balanced TypeScript
  benchmarks unless the simulator has first been deliberately aligned.

## Tests

```bash
PYTHONDONTWRITEBYTECODE=1 PYTHONPATH=python/src \\
  python -m unittest discover -s python/tests -v
```

The package metadata uses an inline summary so all durable Markdown
documentation remains under `docs/`, apart from the repository-level
`README.md` and `AGENTS.md`.
