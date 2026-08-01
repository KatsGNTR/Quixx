"""Statistical bootstrap helpers for simulation output."""

from __future__ import annotations

import numpy as np
from numpy.typing import NDArray


def _bootstrap_means(
    observations: NDArray[np.number],
    samples: int,
    confidence: float,
    seed: int,
) -> NDArray[np.float64]:
    if observations.ndim != 2 or observations.shape[0] < 2:
        raise ValueError("observations must be a two-dimensional array with at least two games")
    if samples < 100:
        raise ValueError("samples must be at least 100")
    if not 0 < confidence < 1:
        raise ValueError("confidence must be between 0 and 1")
    rng = np.random.default_rng(seed)
    game_count = observations.shape[0]
    estimates = np.empty((samples, observations.shape[1]), dtype=np.float64)
    chunk = 256
    for start in range(0, samples, chunk):
        stop = min(samples, start + chunk)
        indices = rng.integers(0, game_count, size=(stop - start, game_count))
        estimates[start:stop] = observations[indices].mean(axis=1)
    alpha = (1 - confidence) / 2
    return np.quantile(estimates, [alpha, 0.5, 1 - alpha], axis=0)


def bootstrap_win_rates(
    winners: NDArray[np.bool_],
    samples: int = 2_000,
    confidence: float = 0.95,
    seed: int = 0,
) -> NDArray[np.float64]:
    """Return lower, median, and upper intervals for per-player win rates."""

    return _bootstrap_means(winners.astype(np.float64), samples, confidence, seed)


def bootstrap_mean_scores(
    scores: NDArray[np.signedinteger],
    samples: int = 2_000,
    confidence: float = 0.95,
    seed: int = 0,
) -> NDArray[np.float64]:
    """Return lower, median, and upper intervals for mean player scores."""

    return _bootstrap_means(scores.astype(np.float64), samples, confidence, seed)
