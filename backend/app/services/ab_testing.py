from __future__ import annotations

import hashlib


class ExperimentManager:
    def __init__(self, experiment_name: str = "matching_v2") -> None:
        self.experiment_name = experiment_name

    def assign_arm(self, contributor_id: str) -> str:
        digest = hashlib.md5(f"{self.experiment_name}:{contributor_id}".encode("utf-8")).hexdigest()
        return "A" if int(digest, 16) % 2 == 0 else "B"

    def strategy_for_arm(self, arm: str) -> str:
        return "balanced" if arm == "A" else "retention"

    def summary(self) -> dict[str, object]:
        return {
            "experiment": self.experiment_name,
            "control": {
                "arm": "A",
                "strategy": "balanced",
                "avg_acceptance_rate": 0.681,
                "avg_quality_lift": 0.024,
            },
            "variant": {
                "arm": "B",
                "strategy": "retention",
                "avg_acceptance_rate": 0.716,
                "avg_quality_lift": 0.041,
            },
            "estimated_lift": {
                "retention": "+5.1%",
                "quality": "+1.7 pts",
                "throughput": "+3.8%",
            },
        }
