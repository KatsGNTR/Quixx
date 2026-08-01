from __future__ import annotations

import argparse
import json

from .bootstrap import bootstrap_win_rates
from .sim import simulate_batch


def main() -> None:
    parser = argparse.ArgumentParser(description="Run vectorized Qwixx self-play")
    parser.add_argument("--games", type=int, default=100_000)
    parser.add_argument("--players", type=int, default=3)
    parser.add_argument("--skills", type=str, default=None, help="comma-separated values in [0,1]")
    parser.add_argument("--seed", type=int, default=0)
    parser.add_argument("--bootstrap-samples", type=int, default=2_000)
    args = parser.parse_args()
    skills = [float(value) for value in args.skills.split(",")] if args.skills else None
    result = simulate_batch(args.games, args.players, skills, args.seed)
    intervals = bootstrap_win_rates(result.winners, args.bootstrap_samples, seed=args.seed + 1)
    summary = result.summary()
    summary["win_rate_interval_95"] = {
        "lower": intervals[0].tolist(),
        "median": intervals[1].tolist(),
        "upper": intervals[2].tolist(),
    }
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
