"""Replay historical delivery deviations on the public demonstration graph."""

import argparse
import csv
import json
from pathlib import Path

from agents.tools.risk_model import simulate
from lakehouse.delivery_history import load_history

DATA = Path(__file__).resolve().parents[1] / "apps/web/data"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    profiles = json.loads((DATA / "scms.json").read_text())["profiles"]
    source = parser.add_mutually_exclusive_group()
    source.add_argument("--history", type=Path, help="Private local CSV or JSON")
    source.add_argument("--mode", choices=sorted(profiles), default="All modes")
    parser.add_argument("--supplier", default="S301")
    parser.add_argument("--late-only", action="store_true", help="Condition on positive delay")
    parser.add_argument("--trials", type=int, default=2000)
    args = parser.parse_args()
    try:
        profile = load_history(args.history) if args.history else profiles[args.mode]
        result = simulate(
            json.loads((DATA / "gold.json").read_text()),
            args.supplier,
            args.trials,
            history=profile,
            late_only=args.late_only,
        )
    except (ValueError, OSError, csv.Error) as error:
        parser.error(str(error))
    print(
        json.dumps(
            {
                "history": "Local" if args.history else f"USAID SCMS / {args.mode}",
                "observed": {k: v for k, v in profile.items() if k != "histogram"},
                "network": "Synthetic Gold snapshot",
                "late_only": args.late_only,
                "seed": 42,
                "simulation": result,
            },
            indent=2,
        )
    )


if __name__ == "__main__":
    main()
