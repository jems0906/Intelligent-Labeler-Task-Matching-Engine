from __future__ import annotations

from dataclasses import dataclass
import random
from typing import Any

import numpy as np


SKILLS = [
    "general",
    "medical",
    "legal",
    "finance",
    "vision",
    "audio",
    "safety",
    "multilingual",
    "reasoning",
    "code",
]

REGIONS = ["NA", "LATAM", "EMEA", "APAC"]
TASK_TEMPLATES = [
    "Review policy-sensitive user generated content for compliance edge cases.",
    "Label nuanced sentiment in complex customer support transcripts.",
    "Classify medical snippets with domain-specific terminology and ambiguity.",
    "Evaluate image annotations with fine-grained object boundary precision.",
    "Audit multilingual responses for factuality and tone consistency.",
    "Score instruction-following quality for long-form reasoning completions.",
]


@dataclass(slots=True)
class ContributorProfile:
    contributor_id: str
    region: str
    primary_skill: str
    skill_vector: np.ndarray
    quality_score: float
    throughput_per_hour: float
    preferred_difficulty: float
    retention_risk: float

    def to_dict(self) -> dict[str, Any]:
        return {
            "contributor_id": self.contributor_id,
            "region": self.region,
            "primary_skill": self.primary_skill,
            "quality_score": round(self.quality_score, 3),
            "throughput_per_hour": round(self.throughput_per_hour, 1),
            "preferred_difficulty": round(self.preferred_difficulty, 3),
            "retention_risk": round(self.retention_risk, 3),
        }


@dataclass(slots=True)
class TaskProfile:
    task_id: str
    required_skill: str
    skill_vector: np.ndarray
    difficulty: float
    reward_usd: float
    eta_minutes: int
    queue_depth: int
    image_nuance: float
    text: str

    def to_dict(self) -> dict[str, Any]:
        return {
            "task_id": self.task_id,
            "required_skill": self.required_skill,
            "difficulty": round(self.difficulty, 3),
            "reward_usd": round(self.reward_usd, 2),
            "eta_minutes": self.eta_minutes,
            "queue_depth": self.queue_depth,
            "image_nuance": round(self.image_nuance, 3),
            "text": self.text,
        }


class SyntheticDataFactory:
    def __init__(self, seed: int = 42) -> None:
        self.rng = np.random.default_rng(seed)
        self.random = random.Random(seed)

    def _skill_vector(self) -> np.ndarray:
        return self.rng.dirichlet(np.ones(len(SKILLS))).astype(np.float32)

    def create_contributors(self, count: int) -> list[ContributorProfile]:
        contributors: list[ContributorProfile] = []
        for idx in range(count):
            vector = self._skill_vector()
            primary_skill = SKILLS[int(np.argmax(vector))]
            contributors.append(
                ContributorProfile(
                    contributor_id=f"ctr_{idx:06d}",
                    region=self.random.choice(REGIONS),
                    primary_skill=primary_skill,
                    skill_vector=vector,
                    quality_score=float(np.clip(self.rng.normal(0.86, 0.08), 0.55, 0.99)),
                    throughput_per_hour=float(np.clip(self.rng.normal(18, 4.5), 6, 40)),
                    preferred_difficulty=float(np.clip(self.rng.normal(0.58, 0.18), 0.1, 0.98)),
                    retention_risk=float(np.clip(self.rng.beta(2, 5), 0.02, 0.95)),
                )
            )
        return contributors

    def create_tasks(self, count: int) -> list[TaskProfile]:
        tasks: list[TaskProfile] = []
        for idx in range(count):
            vector = self._skill_vector()
            required_skill = SKILLS[int(np.argmax(vector))]
            difficulty = float(np.clip(self.rng.normal(0.6, 0.2), 0.05, 0.99))
            text = self.random.choice(TASK_TEMPLATES)
            tasks.append(
                TaskProfile(
                    task_id=f"task_{idx:07d}",
                    required_skill=required_skill,
                    skill_vector=vector,
                    difficulty=difficulty,
                    reward_usd=float(np.clip(3 + difficulty * 12 + self.rng.normal(0, 0.8), 1.5, 22)),
                    eta_minutes=int(np.clip(self.rng.normal(14 + difficulty * 25, 5), 3, 60)),
                    queue_depth=int(self.rng.integers(5, 600)),
                    image_nuance=float(np.clip(self.rng.normal(0.5, 0.2), 0.02, 0.98)),
                    text=text,
                )
            )
        return tasks
