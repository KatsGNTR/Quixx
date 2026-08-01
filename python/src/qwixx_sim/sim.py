"""Vectorized standard-Qwixx self-play.

The simulator advances many independent games together. State uses dense
integer arrays, while dice generation, legality masks, policy evaluation,
scoring, and terminal checks are executed by NumPy's compiled kernels.
"""

from __future__ import annotations

from dataclasses import dataclass
from time import perf_counter
from typing import Sequence

import numpy as np
from numpy.typing import NDArray


IntArray = NDArray[np.signedinteger]
FloatArray = NDArray[np.floating]
BoolArray = NDArray[np.bool_]


@dataclass(frozen=True, slots=True)
class BatchResult:
    """Terminal outputs for a self-play batch."""

    scores: NDArray[np.int16]
    winners: BoolArray
    rounds: NDArray[np.int16]
    penalties: NDArray[np.int8]
    marks: NDArray[np.int8]
    row_locks: BoolArray
    elapsed_seconds: float
    seed: int

    @property
    def games(self) -> int:
        return int(self.scores.shape[0])

    @property
    def players(self) -> int:
        return int(self.scores.shape[1])

    @property
    def games_per_second(self) -> float:
        return self.games / self.elapsed_seconds if self.elapsed_seconds else float("inf")

    def summary(self) -> dict[str, object]:
        return {
            "games": self.games,
            "players": self.players,
            "seed": self.seed,
            "elapsed_seconds": self.elapsed_seconds,
            "games_per_second": self.games_per_second,
            "mean_scores": self.scores.mean(axis=0).tolist(),
            "win_rates": self.winners.mean(axis=0).tolist(),
            "mean_rounds": float(self.rounds.mean()),
        }


def _positions(values: IntArray) -> NDArray[np.int8]:
    """Map rolled values to left-to-right row positions for all four colors."""

    positions = np.empty((values.shape[0], 4), dtype=np.int8)
    positions[:, 0] = values - 2
    positions[:, 1] = values - 2
    positions[:, 2] = 12 - values
    positions[:, 3] = 12 - values
    return positions


def _utilities(
    positions: NDArray[np.int8],
    last: NDArray[np.int8],
    marks: NDArray[np.int8],
    lock_marked: BoolArray,
    locked: BoolArray,
) -> FloatArray:
    valid_range = (positions >= 0) & (positions <= 10)
    advances = positions > last
    terminal_ok = (positions != 10) | (marks >= 5)
    legal = valid_range & advances & terminal_ok & ~locked
    crosses = marks + lock_marked.astype(np.int8)
    gap = positions - last - 1
    utility = (
        crosses.astype(np.float32)
        + 1.0
        - gap.astype(np.float32) * 0.72
        - np.maximum(positions - 7, 0).astype(np.float32) * 0.45
    )
    utility += (positions == 10) * (crosses.astype(np.float32) + 9.0)
    return np.where(legal, utility, -1.0e9)


def _choose(
    utility: FloatArray,
    skill: float,
    rng: np.random.Generator,
) -> tuple[NDArray[np.int64], BoolArray]:
    """Choose a noisy legal move; stronger policies use less exploration."""

    noise_scale = (1.0 - skill) * 5.0
    noisy = utility * (0.35 + 0.65 * skill) + rng.normal(0.0, noise_scale, utility.shape)
    choices = noisy.argmax(axis=1)
    best = noisy[np.arange(noisy.shape[0]), choices]
    threshold = 2.1 - skill * 1.8
    choose = (best > threshold) & (rng.random(utility.shape[0]) > (1 - skill) * 0.15)
    return choices, choose


def _apply_choices(
    game_indices: NDArray[np.int64],
    player_indices: NDArray[np.int64],
    color_choices: NDArray[np.int64],
    positions: NDArray[np.int8],
    choose: BoolArray,
    last: NDArray[np.int8],
    marks: NDArray[np.int8],
    lock_marked: BoolArray,
) -> BoolArray:
    selected_games = game_indices[choose]
    selected_players = player_indices[choose]
    selected_colors = color_choices[choose]
    selected_positions = positions[choose, selected_colors]
    last[selected_games, selected_players, selected_colors] = selected_positions
    marks[selected_games, selected_players, selected_colors] += 1
    terminal = selected_positions == 10
    if terminal.any():
        lock_marked[
            selected_games[terminal],
            selected_players[terminal],
            selected_colors[terminal],
        ] = True
    locks = np.zeros((last.shape[0], 4), dtype=np.bool_)
    if choose.any():
        locks[selected_games, selected_colors] |= terminal
    return locks


def simulate_batch(
    games: int,
    players: int = 3,
    policy_strengths: Sequence[float] | None = None,
    seed: int = 0,
    max_rounds: int = 256,
) -> BatchResult:
    """Simulate independent standard-Qwixx games with vectorized policies.

    Args:
        games: Number of independent games.
        players: Two to five players.
        policy_strengths: Per-player baseline strength in ``[0, 1]``.
        seed: Deterministic random seed.
        max_rounds: Defensive guard for malformed policy changes.
    """

    if games < 1:
        raise ValueError("games must be positive")
    if not 2 <= players <= 5:
        raise ValueError("players must be between 2 and 5")
    strengths = np.asarray(
        policy_strengths if policy_strengths is not None else np.linspace(0.55, 0.9, players),
        dtype=np.float32,
    )
    if strengths.shape != (players,) or np.any((strengths < 0) | (strengths > 1)):
        raise ValueError("policy_strengths must contain one value in [0, 1] per player")

    started = perf_counter()
    rng = np.random.default_rng(seed)
    last = np.full((games, players, 4), -1, dtype=np.int8)
    marks = np.zeros((games, players, 4), dtype=np.int8)
    lock_marked = np.zeros((games, players, 4), dtype=np.bool_)
    penalties = np.zeros((games, players), dtype=np.int8)
    locked = np.zeros((games, 4), dtype=np.bool_)
    active = np.zeros(games, dtype=np.int8)
    done = np.zeros(games, dtype=np.bool_)
    rounds = np.zeros(games, dtype=np.int16)

    all_games = np.arange(games, dtype=np.int64)
    for _ in range(max_rounds):
        live = ~done
        if not live.any():
            break
        live_games = all_games[live]
        count = live_games.size
        rounds[live_games] += 1
        white = rng.integers(1, 7, size=(count, 2), dtype=np.int8)
        colored = rng.integers(1, 7, size=(count, 4), dtype=np.int8)
        white_sum = white.sum(axis=1, dtype=np.int8)
        white_positions = _positions(white_sum)
        active_marked = np.zeros(count, dtype=np.bool_)
        pending_locks = np.zeros((games, 4), dtype=np.bool_)

        # First action is simultaneous for all players. All policies see the
        # same pre-action lock state, which preserves same-roll row locking.
        for player in range(players):
            player_indices = np.full(count, player, dtype=np.int64)
            utility = _utilities(
                white_positions,
                last[live_games, player],
                marks[live_games, player],
                lock_marked[live_games, player],
                locked[live_games],
            )
            choices, choose = _choose(utility, float(strengths[player]), rng)
            new_locks = _apply_choices(
                live_games,
                player_indices,
                choices,
                white_positions,
                choose,
                last,
                marks,
                lock_marked,
            )
            pending_locks |= new_locks
            active_marked |= choose & (active[live_games] == player)

        locked |= pending_locks
        ended_after_white = locked.sum(axis=1) >= 2
        done |= ended_after_white

        # Active-player colored action. Eight columns represent the two white
        # dice paired with each of four colored dice.
        live_color = ~done
        if live_color.any():
            color_games = all_games[live_color]
            live_lookup = np.full(games, -1, dtype=np.int64)
            live_lookup[live_games] = np.arange(live_games.size, dtype=np.int64)
            source_rows = live_lookup[color_games]
            color_count = color_games.size
            active_color = active[color_games].astype(np.int64)
            candidate_values = (
                colored[source_rows, :, None] + white[source_rows, None, :]
            ).reshape(color_count, 8)
            candidate_colors = np.repeat(np.arange(4, dtype=np.int64), 2)
            positions8 = np.empty_like(candidate_values, dtype=np.int8)
            positions8[:, 0:4] = candidate_values[:, 0:4] - 2
            positions8[:, 4:8] = 12 - candidate_values[:, 4:8]

            utilities8 = np.full((color_count, 8), -1.0e9, dtype=np.float32)
            for column, color in enumerate(candidate_colors):
                position = positions8[:, column]
                row_last = last[color_games, active_color, color]
                row_marks = marks[color_games, active_color, color]
                row_lock = lock_marked[color_games, active_color, color]
                legal = (
                    (position >= 0)
                    & (position <= 10)
                    & (position > row_last)
                    & ((position != 10) | (row_marks >= 5))
                    & ~locked[color_games, color]
                )
                crosses = row_marks + row_lock.astype(np.int8)
                gap = position - row_last - 1
                value = crosses + 1.3 - gap * 0.72 - np.maximum(position - 7, 0) * 0.45
                value += (position == 10) * (crosses + 9.0)
                utilities8[:, column] = np.where(legal, value, -1.0e9)

            # Strength differs per active player, so generate policy noise and
            # thresholds row-wise.
            active_skill = strengths[active_color]
            noisy = (
                utilities8 * (0.35 + 0.65 * active_skill)[:, None]
                + rng.normal(size=utilities8.shape) * ((1 - active_skill) * 5.0)[:, None]
            )
            choices8 = noisy.argmax(axis=1)
            best8 = noisy[np.arange(color_count), choices8]
            choose8 = (best8 > (2.1 - active_skill * 1.8)) & (
                rng.random(color_count) > (1 - active_skill) * 0.15
            )
            chosen_colors = candidate_colors[choices8]
            selected_games = color_games[choose8]
            selected_players = active_color[choose8]
            selected_colors = chosen_colors[choose8]
            selected_positions = positions8[choose8, choices8[choose8]]
            last[selected_games, selected_players, selected_colors] = selected_positions
            marks[selected_games, selected_players, selected_colors] += 1
            terminal = selected_positions == 10
            if terminal.any():
                lock_marked[selected_games[terminal], selected_players[terminal], selected_colors[terminal]] = True
                locked[selected_games[terminal], selected_colors[terminal]] = True

            marked_lookup = np.zeros(games, dtype=np.bool_)
            marked_lookup[selected_games] = True
            active_mark_lookup = np.zeros(games, dtype=np.bool_)
            active_mark_lookup[live_games] = active_marked
            penalty_games = color_games[~marked_lookup[color_games] & ~active_mark_lookup[color_games]]
            penalties[penalty_games, active[penalty_games]] += 1

        done |= (locked.sum(axis=1) >= 2) | (penalties.max(axis=1) >= 4)
        active[live_games] = (active[live_games] + 1) % players
    else:
        raise RuntimeError(f"simulation exceeded max_rounds={max_rounds}")

    crosses = marks.astype(np.int16) + lock_marked.astype(np.int16)
    scores = ((crosses * (crosses + 1)) // 2).sum(axis=2) - penalties.astype(np.int16) * 5
    highest = scores.max(axis=1, keepdims=True)
    winners = scores == highest
    return BatchResult(
        scores=scores.astype(np.int16),
        winners=winners,
        rounds=rounds,
        penalties=penalties,
        marks=marks,
        row_locks=lock_marked,
        elapsed_seconds=perf_counter() - started,
        seed=seed,
    )
