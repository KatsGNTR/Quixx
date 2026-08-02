from __future__ import annotations

import unittest
from pathlib import Path

from qwixx_sim.calibration import (
    CalibrationGate,
    CalibrationRecord,
    dataset_hash,
    gate_report,
    load_jsonl,
    run_calibration,
    split_by_account_time,
)


FIXTURE = Path(__file__).parent / "fixtures" / "calibration-synthetic.jsonl"
TEST_GATE = CalibrationGate(
    min_games=18,
    min_accounts=6,
    min_validation_games=6,
    min_slice_games=2,
)


class CalibrationTests(unittest.TestCase):
    def setUp(self) -> None:
        self.records = load_jsonl(FIXTURE)

    def test_default_production_gate_fails_closed(self) -> None:
        report = gate_report(self.records)
        self.assertFalse(report["ready"])
        self.assertIn("eligible_games:18/300", report["reasons"])
        self.assertIn("distinct_accounts:6/30", report["reasons"])

    def test_account_time_split_never_leaks_an_account(self) -> None:
        training, validation = split_by_account_time(self.records)
        training_accounts = {record.account_group for record in training}
        validation_accounts = {record.account_group for record in validation}
        self.assertTrue(training_accounts)
        self.assertTrue(validation_accounts)
        self.assertTrue(training_accounts.isdisjoint(validation_accounts))
        self.assertEqual(validation_accounts, {"E", "F"})

    def test_candidate_report_is_reproducible(self) -> None:
        first = run_calibration(self.records, gate=TEST_GATE, seed=73)
        second = run_calibration(list(reversed(self.records)), gate=TEST_GATE, seed=73)
        self.assertEqual(first, second)
        self.assertEqual(first["status"], "candidate_evaluated")
        self.assertEqual(first["gate"]["validation_games"], 6)
        self.assertEqual(
            first["dataset_sha256"],
            dataset_hash(self.records),
        )
        self.assertIn("mae", first["baseline"])
        self.assertIn("mae", first["ridge"])
        self.assertEqual(
            first["ridge"]["feature_order"],
            [
                "intercept",
                "mean_quality",
                "log_assessed_decisions",
                "blunder_rate",
                "bot_count",
                "difficulty_beginner",
                "difficulty_expert",
            ],
        )
        self.assertFalse(first["publication_gate"]["ready"])
        self.assertTrue(first["publication_gate"]["reasons"])

    def test_extract_schema_rejects_direct_identity_fields(self) -> None:
        unsafe = self.records[0].canonical()
        unsafe["owner_user_id"] = "must-not-enter-analysis-files"
        with self.assertRaisesRegex(ValueError, "extra=.*owner_user_id"):
            CalibrationRecord.from_mapping(unsafe)


if __name__ == "__main__":
    unittest.main()
