"""Reproducible candidate calibration for the human training signal.

The production gate intentionally fails closed. No model is fitted until the
privacy-safe extract contains enough completed trainer games, distinct account
groups, held-out games, and coverage for every supported bot-count/difficulty
slice.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
from collections import Counter
from dataclasses import asdict, dataclass
from datetime import date
from pathlib import Path
from typing import Iterable, Mapping, Sequence

import numpy as np
from numpy.typing import NDArray


CALIBRATION_VERSION = "human-strength-v1-candidate"
TRAINING_SIGNAL_VERSION = "training-signal-v1"
SUPPORTED_DIFFICULTIES = ("beginner", "standard", "expert")
SUPPORTED_BOT_COUNTS = (1, 2, 3)
FEATURE_ORDER = (
    "mean_quality",
    "log_assessed_decisions",
    "blunder_rate",
    "bot_count",
    "difficulty_beginner",
    "difficulty_expert",
)
EXPECTED_FIELDS = {
    "account_group",
    "completed_date",
    "bot_count",
    "difficulty",
    "human_score",
    "opponent_mean_score",
    "won",
    "assessed_decisions",
    "mean_quality",
    "blunders",
    "state_version",
    "bot_policy",
}


@dataclass(frozen=True, slots=True)
class CalibrationGate:
    min_games: int = 300
    min_accounts: int = 30
    min_validation_games: int = 60
    min_slice_games: int = 30


@dataclass(frozen=True, slots=True)
class CalibrationRecord:
    account_group: str
    completed_date: date
    bot_count: int
    difficulty: str
    human_score: float
    opponent_mean_score: float
    won: bool
    assessed_decisions: int
    mean_quality: float
    blunders: int
    state_version: int
    bot_policy: str

    @property
    def score_margin(self) -> float:
        return self.human_score - self.opponent_mean_score

    @classmethod
    def from_mapping(cls, value: Mapping[str, object]) -> "CalibrationRecord":
        fields = set(value)
        if fields != EXPECTED_FIELDS:
            missing = sorted(EXPECTED_FIELDS - fields)
            extra = sorted(fields - EXPECTED_FIELDS)
            raise ValueError(f"invalid calibration fields; missing={missing}, extra={extra}")

        record = cls(
            account_group=str(value["account_group"]),
            completed_date=date.fromisoformat(str(value["completed_date"])),
            bot_count=int(value["bot_count"]),
            difficulty=str(value["difficulty"]),
            human_score=float(value["human_score"]),
            opponent_mean_score=float(value["opponent_mean_score"]),
            won=bool(value["won"]),
            assessed_decisions=int(value["assessed_decisions"]),
            mean_quality=float(value["mean_quality"]),
            blunders=int(value["blunders"]),
            state_version=int(value["state_version"]),
            bot_policy=str(value["bot_policy"]),
        )
        record.validate()
        return record

    def validate(self) -> None:
        if not self.account_group:
            raise ValueError("account_group must be non-empty")
        if self.bot_count not in SUPPORTED_BOT_COUNTS:
            raise ValueError("bot_count must be between one and three")
        if self.difficulty not in SUPPORTED_DIFFICULTIES:
            raise ValueError("unsupported difficulty")
        if not math.isfinite(self.human_score) or not math.isfinite(self.opponent_mean_score):
            raise ValueError("scores must be finite")
        if self.assessed_decisions < 0 or self.blunders < 0:
            raise ValueError("decision counts must be non-negative")
        if self.blunders > self.assessed_decisions:
            raise ValueError("blunders cannot exceed assessed decisions")
        if not 0 <= self.mean_quality <= 1:
            raise ValueError("mean_quality must be between zero and one")

    def canonical(self) -> dict[str, object]:
        return {
            **asdict(self),
            "completed_date": self.completed_date.isoformat(),
        }


def load_jsonl(path: str | Path) -> list[CalibrationRecord]:
    records: list[CalibrationRecord] = []
    with Path(path).open("r", encoding="utf-8") as source:
        for line_number, line in enumerate(source, start=1):
            if not line.strip():
                continue
            try:
                value = json.loads(line)
                if not isinstance(value, dict):
                    raise ValueError("row is not an object")
                records.append(CalibrationRecord.from_mapping(value))
            except (json.JSONDecodeError, TypeError, ValueError) as error:
                raise ValueError(f"invalid calibration row {line_number}: {error}") from error
    return records


def dataset_hash(records: Iterable[CalibrationRecord]) -> str:
    rows = sorted(
        (record.canonical() for record in records),
        key=lambda row: json.dumps(row, sort_keys=True, separators=(",", ":")),
    )
    payload = "\n".join(
        json.dumps(row, sort_keys=True, separators=(",", ":")) for row in rows
    ).encode("utf-8")
    return hashlib.sha256(payload).hexdigest()


def compatible_records(records: Sequence[CalibrationRecord]) -> list[CalibrationRecord]:
    return sorted(
        (
            record
            for record in records
            if record.state_version == 1
            and record.bot_policy == "race-to-lock"
            and record.assessed_decisions > 0
        ),
        key=lambda record: (
            record.completed_date,
            record.account_group,
            record.bot_count,
            record.difficulty,
        ),
    )


def split_by_account_time(
    records: Sequence[CalibrationRecord], validation_fraction: float = 0.2
) -> tuple[list[CalibrationRecord], list[CalibrationRecord]]:
    if not 0 < validation_fraction < 1:
        raise ValueError("validation_fraction must be between zero and one")
    accounts: dict[str, date] = {}
    for record in records:
        accounts[record.account_group] = min(
            accounts.get(record.account_group, record.completed_date),
            record.completed_date,
        )
    if len(accounts) < 2:
        return list(records), []

    ordered_accounts = sorted(accounts, key=lambda account: (accounts[account], account))
    validation_accounts_count = max(1, math.ceil(len(ordered_accounts) * validation_fraction))
    validation_accounts = set(ordered_accounts[-validation_accounts_count:])
    training = [record for record in records if record.account_group not in validation_accounts]
    validation = [record for record in records if record.account_group in validation_accounts]
    return training, validation


def gate_report(
    records: Sequence[CalibrationRecord], gate: CalibrationGate = CalibrationGate()
) -> dict[str, object]:
    eligible = compatible_records(records)
    training, validation = split_by_account_time(eligible)
    accounts = {record.account_group for record in eligible}
    slices = Counter((record.bot_count, record.difficulty) for record in eligible)
    required_slices = [
        (bot_count, difficulty)
        for bot_count in SUPPORTED_BOT_COUNTS
        for difficulty in SUPPORTED_DIFFICULTIES
    ]
    reasons: list[str] = []
    if len(eligible) < gate.min_games:
        reasons.append(f"eligible_games:{len(eligible)}/{gate.min_games}")
    if len(accounts) < gate.min_accounts:
        reasons.append(f"distinct_accounts:{len(accounts)}/{gate.min_accounts}")
    if len(validation) < gate.min_validation_games:
        reasons.append(f"validation_games:{len(validation)}/{gate.min_validation_games}")
    for bot_count, difficulty in required_slices:
        count = slices[(bot_count, difficulty)]
        if count < gate.min_slice_games:
            reasons.append(
                f"slice_{bot_count}_{difficulty}:{count}/{gate.min_slice_games}"
            )

    return {
        "ready": not reasons,
        "reasons": reasons,
        "eligible_games": len(eligible),
        "excluded_games": len(records) - len(eligible),
        "distinct_accounts": len(accounts),
        "training_games": len(training),
        "validation_games": len(validation),
        "slices": {
            f"{bot_count}-{difficulty}": slices[(bot_count, difficulty)]
            for bot_count, difficulty in required_slices
        },
        "thresholds": asdict(gate),
    }


def _feature_matrix(records: Sequence[CalibrationRecord]) -> NDArray[np.float64]:
    return np.asarray(
        [
            [
                record.mean_quality,
                math.log1p(record.assessed_decisions),
                record.blunders / max(1, record.assessed_decisions),
                float(record.bot_count),
                float(record.difficulty == "beginner"),
                float(record.difficulty == "expert"),
            ]
            for record in records
        ],
        dtype=np.float64,
    )


def _targets(records: Sequence[CalibrationRecord]) -> NDArray[np.float64]:
    return np.asarray([record.score_margin for record in records], dtype=np.float64)


def _fit_ridge(
    training: Sequence[CalibrationRecord], validation: Sequence[CalibrationRecord], alpha: float
) -> tuple[NDArray[np.float64], NDArray[np.float64], NDArray[np.float64]]:
    train_features = _feature_matrix(training)
    validation_features = _feature_matrix(validation)
    means = train_features.mean(axis=0)
    scales = train_features.std(axis=0)
    scales[scales == 0] = 1
    train_design = np.column_stack(
        [np.ones(len(training)), (train_features - means) / scales]
    )
    validation_design = np.column_stack(
        [np.ones(len(validation)), (validation_features - means) / scales]
    )
    penalty = np.eye(train_design.shape[1], dtype=np.float64)
    penalty[0, 0] = 0
    coefficients = np.linalg.solve(
        train_design.T @ train_design + alpha * penalty,
        train_design.T @ _targets(training),
    )
    return coefficients, train_design @ coefficients, validation_design @ coefficients


def _metrics(actual: NDArray[np.float64], predicted: NDArray[np.float64]) -> dict[str, float]:
    errors = predicted - actual
    bins = np.array_split(np.argsort(predicted), min(5, len(predicted)))
    calibration_error = sum(
        len(indices) * abs(float(predicted[indices].mean() - actual[indices].mean()))
        for indices in bins
        if len(indices)
    ) / len(predicted)
    return {
        "mae": float(np.abs(errors).mean()),
        "rmse": float(np.sqrt(np.square(errors).mean())),
        "calibration_error": float(calibration_error),
    }


def _bootstrap_mae_improvement(
    actual: NDArray[np.float64],
    baseline: NDArray[np.float64],
    model: NDArray[np.float64],
    seed: int,
    samples: int = 1_000,
) -> list[float]:
    rng = np.random.default_rng(seed)
    improvements = np.empty(samples, dtype=np.float64)
    for index in range(samples):
        sample = rng.integers(0, len(actual), size=len(actual))
        baseline_mae = np.abs(baseline[sample] - actual[sample]).mean()
        model_mae = np.abs(model[sample] - actual[sample]).mean()
        improvements[index] = baseline_mae - model_mae
    return np.quantile(improvements, [0.025, 0.5, 0.975]).tolist()


def run_calibration(
    records: Sequence[CalibrationRecord],
    gate: CalibrationGate = CalibrationGate(),
    seed: int = 20260802,
    ridge_alpha: float = 1.0,
) -> dict[str, object]:
    report: dict[str, object] = {
        "calibration_version": CALIBRATION_VERSION,
        "input_signal_version": TRAINING_SIGNAL_VERSION,
        "dataset_sha256": dataset_hash(records),
        "seed": seed,
        "gate": gate_report(records, gate),
    }
    gate_state = report["gate"]
    if not isinstance(gate_state, dict) or not gate_state["ready"]:
        report["status"] = "insufficient_data"
        return report

    eligible = compatible_records(records)
    training, validation = split_by_account_time(eligible)
    coefficients, _, model_predictions = _fit_ridge(
        training, validation, ridge_alpha
    )
    actual = _targets(validation)
    baseline_predictions = np.full(len(validation), _targets(training).mean())
    baseline_metrics = _metrics(actual, baseline_predictions)
    ridge_metrics = _metrics(actual, model_predictions)
    improvement_interval = _bootstrap_mae_improvement(
        actual, baseline_predictions, model_predictions, seed
    )
    slices: dict[str, dict[str, object]] = {}
    for bot_count in SUPPORTED_BOT_COUNTS:
        for difficulty in SUPPORTED_DIFFICULTIES:
            indices = np.asarray(
                [
                    index
                    for index, record in enumerate(validation)
                    if record.bot_count == bot_count and record.difficulty == difficulty
                ],
                dtype=np.int64,
            )
            if len(indices):
                slices[f"{bot_count}-{difficulty}"] = {
                    "games": len(indices),
                    "baseline": _metrics(actual[indices], baseline_predictions[indices]),
                    "ridge": _metrics(actual[indices], model_predictions[indices]),
                }

    expected_slice_names = {
        f"{bot_count}-{difficulty}"
        for bot_count in SUPPORTED_BOT_COUNTS
        for difficulty in SUPPORTED_DIFFICULTIES
    }
    evaluation_reasons: list[str] = []
    missing_slices = sorted(expected_slice_names - slices.keys())
    if missing_slices:
        evaluation_reasons.append(f"missing_validation_slices:{','.join(missing_slices)}")
    if ridge_metrics["mae"] >= baseline_metrics["mae"]:
        evaluation_reasons.append("ridge_mae_not_below_baseline")
    if improvement_interval[0] <= 0:
        evaluation_reasons.append("mae_improvement_interval_not_wholly_positive")
    materially_worse_slices = sorted(
        name
        for name, metrics in slices.items()
        if metrics["ridge"]["mae"] > metrics["baseline"]["mae"] * 1.10
    )
    if materially_worse_slices:
        evaluation_reasons.append(
            f"slice_mae_regression_over_10_percent:{','.join(materially_worse_slices)}"
        )

    report.update(
        {
            "status": "candidate_evaluated",
            "target": "human final-score margin versus the mean bot score",
            "split": "latest 20% of account groups by first completion date",
            "baseline": baseline_metrics,
            "ridge": {
                **ridge_metrics,
                "alpha": ridge_alpha,
                "feature_order": ["intercept", *FEATURE_ORDER],
                "standardized_coefficients": coefficients.tolist(),
            },
            "mae_improvement_interval_95": improvement_interval,
            "validation_slices": slices,
            "publication_gate": {
                "ready": not evaluation_reasons,
                "reasons": evaluation_reasons,
                "maximum_slice_mae_regression_ratio": 1.10,
            },
        }
    )
    return report


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Evaluate the versioned Qwixx human-strength calibration candidate"
    )
    parser.add_argument("--input", required=True, help="privacy-safe JSONL extract")
    parser.add_argument("--output", default=None, help="optional JSON report path")
    parser.add_argument("--seed", type=int, default=20260802)
    args = parser.parse_args()

    report = run_calibration(load_jsonl(args.input), seed=args.seed)
    encoded = json.dumps(report, indent=2, sort_keys=True)
    if args.output:
        Path(args.output).write_text(f"{encoded}\n", encoding="utf-8")
    else:
        print(encoded)


if __name__ == "__main__":
    main()
