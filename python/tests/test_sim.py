import unittest

import numpy as np

from qwixx_sim import bootstrap_mean_scores, bootstrap_win_rates, simulate_batch


class SimulationTests(unittest.TestCase):
    def test_deterministic_batch(self) -> None:
        first = simulate_batch(128, players=3, seed=42)
        second = simulate_batch(128, players=3, seed=42)
        np.testing.assert_array_equal(first.scores, second.scores)
        np.testing.assert_array_equal(first.winners, second.winners)

    def test_terminal_shapes_and_ranges(self) -> None:
        result = simulate_batch(512, players=4, seed=7)
        self.assertEqual(result.scores.shape, (512, 4))
        self.assertEqual(result.marks.shape, (512, 4, 4))
        self.assertTrue(np.all(result.winners.sum(axis=1) >= 1))
        self.assertTrue(np.all(result.penalties <= 4))
        self.assertTrue(np.all(result.marks <= 11))

    def test_stronger_policy_wins_more_often(self) -> None:
        result = simulate_batch(5_000, players=2, policy_strengths=[0.2, 0.95], seed=19)
        rates = result.winners.mean(axis=0)
        self.assertGreater(rates[1], rates[0])

    def test_bootstrap_intervals(self) -> None:
        result = simulate_batch(400, players=3, seed=3)
        wins = bootstrap_win_rates(result.winners, samples=200, seed=4)
        scores = bootstrap_mean_scores(result.scores, samples=200, seed=5)
        self.assertEqual(wins.shape, (3, 3))
        self.assertEqual(scores.shape, (3, 3))
        self.assertTrue(np.all(wins[0] <= wins[1]))
        self.assertTrue(np.all(wins[1] <= wins[2]))


if __name__ == "__main__":
    unittest.main()
