from __future__ import annotations

import argparse
import csv
from pathlib import Path
import random
import sys

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from app.services.synthetic_data import SyntheticDataFactory


def generate_records(records: int, output: Path, seed: int) -> None:
    rng = random.Random(seed)
    factory = SyntheticDataFactory(seed=seed)
    contributors = factory.create_contributors(5000)
    tasks = factory.create_tasks(2500)

    output.parent.mkdir(parents=True, exist_ok=True)
    with output.open("w", newline="", encoding="utf-8") as csvfile:
        writer = csv.writer(csvfile)
        writer.writerow(
            [
                "event_id",
                "contributor_id",
                "task_id",
                "accepted",
                "quality_score",
                "latency_seconds",
                "reward_usd",
                "experiment_arm",
            ]
        )

        for idx in range(records):
            contributor = contributors[idx % len(contributors)]
            task = tasks[rng.randrange(len(tasks))]
            accepted = 1 if rng.random() < 0.72 else 0
            quality = max(0.4, min(0.99, contributor.quality_score + rng.uniform(-0.08, 0.05)))
            latency_seconds = max(10, int(task.eta_minutes * rng.uniform(35, 75)))
            arm = "A" if idx % 2 == 0 else "B"
            writer.writerow(
                [
                    f"evt_{idx:08d}",
                    contributor.contributor_id,
                    task.task_id,
                    accepted,
                    round(quality, 3),
                    latency_seconds,
                    round(task.reward_usd, 2),
                    arm,
                ]
            )


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate synthetic labeling records.")
    parser.add_argument("--records", type=int, default=1_000_000)
    parser.add_argument("--output", type=Path, default=Path("synthetic_records.csv"))
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()

    generate_records(records=args.records, output=args.output, seed=args.seed)
    print(f"Wrote {args.records:,} records to {args.output}")


if __name__ == "__main__":
    main()
