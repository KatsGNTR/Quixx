# qwixx-sim

Vectorized, deterministic Qwixx self-play for calibration, policy baselines,
and statistical bootstrapping. The batch state is stored in compact NumPy
arrays and the expensive arithmetic runs in NumPy's compiled kernels.

```bash
python -m pip install -e ./python
qwixx-sim --games 100000 --players 3 --skills 0.55,0.72,0.9 --seed 42
```

Python API:

```python
from qwixx_sim import simulate_batch, bootstrap_win_rates

result = simulate_batch(
    games=100_000,
    players=3,
    policy_strengths=[0.55, 0.72, 0.9],
    seed=42,
)
intervals = bootstrap_win_rates(result.winners, samples=2_000, seed=7)
print(result.scores.mean(axis=0), intervals)
```

`policy_strengths` is a baseline-policy parameter in `[0, 1]`, not an Elo
rating. Use the outputs to seed agents, create calibration ladders, or verify
training improvements. The browser app's displayed rating is deliberately
labeled provisional and is not a population-calibrated rating.
