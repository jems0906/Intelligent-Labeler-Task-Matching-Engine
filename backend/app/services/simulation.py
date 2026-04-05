from __future__ import annotations

import math
from typing import Sequence

from .synthetic_data import ContributorProfile, TaskProfile


class GrowthSimulator:
    def simulate(self, contributor: ContributorProfile, tasks: Sequence[TaskProfile]) -> dict[str, object]:
        avg_difficulty = sum(task.difficulty for task in tasks) / max(len(tasks), 1)
        avg_reward = sum(task.reward_usd for task in tasks) / max(len(tasks), 1)
        workload = sum(task.eta_minutes for task in tasks)

        alignment = 1 - abs(avg_difficulty - contributor.preferred_difficulty)
        burnout_risk = min(0.98, max(0.02, workload / 240))
        retention_score = self._sigmoid(
            1.4 * alignment
            + 1.1 * contributor.quality_score
            + 0.45 * (avg_reward / 10)
            - 1.3 * contributor.retention_risk
            - 0.9 * burnout_risk
        )

        recommendation = (
            "Increase stretch assignments"
            if alignment > 0.82 and contributor.quality_score > 0.88
            else "Keep balanced queue"
            if alignment > 0.68
            else "Route to easier calibration tasks"
        )

        projected_weekly_tasks = int(contributor.throughput_per_hour * 18 * max(0.6, retention_score))
        return {
            "contributor_id": contributor.contributor_id,
            "predicted_retention_probability": round(retention_score, 3),
            "burnout_risk": round(burnout_risk, 3),
            "recommended_assignment_mode": recommendation,
            "projected_weekly_tasks": projected_weekly_tasks,
            "avg_reward_usd": round(avg_reward, 2),
            "difficulty_alignment": round(alignment, 3),
        }

    @staticmethod
    def _sigmoid(value: float) -> float:
        return 1 / (1 + math.exp(-value))
