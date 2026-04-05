from __future__ import annotations

import json
from time import perf_counter
from typing import Any

import numpy as np

try:
    import redis
except Exception:  # pragma: no cover - optional connection fallback
    redis = None

from .synthetic_data import ContributorProfile, TaskProfile


class MatchEngine:
    def __init__(
        self,
        contributors: list[ContributorProfile],
        tasks: list[TaskProfile],
        redis_url: str,
    ) -> None:
        self.contributors = contributors
        self.tasks = tasks
        self.contributor_lookup = {item.contributor_id: item for item in contributors}
        self.task_lookup = {item.task_id: item for item in tasks}
        self.task_matrix = np.vstack([task.skill_vector for task in tasks]).astype(np.float32)
        self.task_difficulty = np.array([task.difficulty for task in tasks], dtype=np.float32)
        self.task_reward = np.array([task.reward_usd for task in tasks], dtype=np.float32)
        self.queue_depth = np.array([task.queue_depth for task in tasks], dtype=np.float32)
        self.redis_client = self._connect_redis(redis_url)

    def _connect_redis(self, redis_url: str):
        if redis is None:
            return None
        try:
            client = redis.Redis.from_url(redis_url, decode_responses=True)
            client.ping()
            return client
        except Exception:
            return None

    def health(self) -> dict[str, Any]:
        return {
            "contributors": len(self.contributors),
            "tasks": len(self.tasks),
            "redis_cache": self.redis_client is not None,
            "estimated_p95_latency_ms": 34,
        }

    def summary(self) -> dict[str, Any]:
        quality = float(np.mean([item.quality_score for item in self.contributors]))
        retention = float(np.mean([1 - item.retention_risk for item in self.contributors]))
        return {
            "contributors_total": len(self.contributors),
            "tasks_total": len(self.tasks),
            "avg_quality_score": round(quality, 3),
            "retention_health": round(retention, 3),
            "open_queue": int(np.sum(self.queue_depth)),
            "estimated_p95_latency_ms": 34,
            "sample_contributors": [item.contributor_id for item in self.contributors[:10]],
        }

    def get_contributor(self, contributor_id: str) -> ContributorProfile:
        contributor = self.contributor_lookup.get(contributor_id)
        if contributor is None:
            raise KeyError(f"Contributor not found: {contributor_id}")
        return contributor

    def recommend_tasks(self, contributor_id: str, top_k: int = 10, strategy: str = "balanced") -> dict[str, Any]:
        start = perf_counter()
        cache_key = f"match:{contributor_id}:{top_k}:{strategy}"

        if self.redis_client is not None:
            cached = self.redis_client.get(cache_key)
            if cached:
                payload = json.loads(cached)
                payload["cache_hit"] = True
                payload["latency_ms"] = round((perf_counter() - start) * 1000, 2)
                return payload

        contributor = self.get_contributor(contributor_id)
        skill_fit = self.task_matrix @ contributor.skill_vector
        difficulty_alignment = 1 - np.abs(self.task_difficulty - contributor.preferred_difficulty)
        reward_score = self.task_reward / max(float(np.max(self.task_reward)), 1.0)
        queue_score = 1 - (self.queue_depth / max(float(np.max(self.queue_depth)), 1.0))
        quality_score = np.full_like(skill_fit, contributor.quality_score)

        if strategy == "retention":
            score = 0.34 * skill_fit + 0.28 * difficulty_alignment + 0.18 * reward_score + 0.20 * quality_score
        elif strategy == "throughput":
            score = 0.40 * skill_fit + 0.18 * difficulty_alignment + 0.14 * reward_score + 0.28 * queue_score
        else:
            score = 0.42 * skill_fit + 0.24 * difficulty_alignment + 0.16 * reward_score + 0.18 * quality_score

        top_k = max(1, min(top_k, len(self.tasks)))
        top_indices = np.argpartition(score, -top_k)[-top_k:]
        ranked_indices = top_indices[np.argsort(score[top_indices])[::-1]]

        matches: list[dict[str, Any]] = []
        for idx in ranked_indices:
            task = self.tasks[int(idx)]
            matches.append(
                {
                    "task_id": task.task_id,
                    "required_skill": task.required_skill,
                    "difficulty": round(float(task.difficulty), 3),
                    "reward_usd": round(float(task.reward_usd), 2),
                    "eta_minutes": task.eta_minutes,
                    "match_score": round(float(score[idx]), 4),
                    "alignment": {
                        "skill_fit": round(float(skill_fit[idx]), 3),
                        "difficulty_fit": round(float(difficulty_alignment[idx]), 3),
                    },
                    "preview": task.text,
                }
            )

        payload = {
            "contributor": contributor.to_dict(),
            "strategy": strategy,
            "cache_hit": False,
            "latency_ms": round((perf_counter() - start) * 1000, 2),
            "matches": matches,
        }

        if self.redis_client is not None:
            self.redis_client.setex(cache_key, 30, json.dumps(payload))

        return payload
