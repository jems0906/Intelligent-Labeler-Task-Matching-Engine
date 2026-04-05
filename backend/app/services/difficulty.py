from __future__ import annotations

from typing import Sequence

import numpy as np
from sklearn.ensemble import RandomForestRegressor
from sklearn.feature_extraction.text import TfidfVectorizer

try:
    from sentence_transformers import SentenceTransformer
except Exception:  # pragma: no cover - optional dependency fallback
    SentenceTransformer = None

from .synthetic_data import TaskProfile


class DifficultyEstimator:
    def __init__(self, enable_sentence_transformer: bool = False) -> None:
        self.vectorizer = TfidfVectorizer(max_features=180, ngram_range=(1, 2), stop_words="english")
        self.model = RandomForestRegressor(n_estimators=48, max_depth=10, random_state=42)
        self.embedding_model = None
        self.embedding_backend = "tfidf"

        if enable_sentence_transformer and SentenceTransformer is not None:
            try:
                self.embedding_model = SentenceTransformer("all-MiniLM-L6-v2")
                self.embedding_backend = "sentence-transformer"
            except Exception:
                self.embedding_model = None
                self.embedding_backend = "tfidf"

    def fit(self, tasks: Sequence[TaskProfile]) -> None:
        texts = [task.text for task in tasks]
        self.vectorizer.fit(texts)
        features = self._build_features(
            texts=texts,
            image_nuance=[task.image_nuance for task in tasks],
            instruction_steps=[max(2, task.eta_minutes // 6) for task in tasks],
        )
        targets = np.array([task.difficulty for task in tasks], dtype=np.float32)
        self.model.fit(features, targets)

    def estimate(self, text: str, image_nuance: float, instruction_steps: int = 3) -> dict[str, float | str]:
        features = self._build_features([text], [image_nuance], [instruction_steps])
        score = float(np.clip(self.model.predict(features)[0], 0.01, 0.99))
        band = "easy" if score < 0.35 else "medium" if score < 0.7 else "hard"
        return {
            "difficulty_score": round(score, 3),
            "difficulty_band": band,
            "embedding_backend": self.embedding_backend,
        }

    def _build_features(
        self,
        texts: Sequence[str],
        image_nuance: Sequence[float],
        instruction_steps: Sequence[int],
    ) -> np.ndarray:
        tfidf = self.vectorizer.transform(texts).toarray()
        lengths = np.array([len(text.split()) for text in texts], dtype=np.float32).reshape(-1, 1) / 80.0
        punctuation = np.array([text.count(",") + text.count(";") + text.count(":") for text in texts], dtype=np.float32).reshape(-1, 1) / 10.0
        nuance = np.array(image_nuance, dtype=np.float32).reshape(-1, 1)
        steps = np.array(instruction_steps, dtype=np.float32).reshape(-1, 1) / 10.0
        heuristic = np.concatenate([lengths, punctuation, nuance, steps], axis=1)

        if self.embedding_model is not None:
            embeddings = np.asarray(self.embedding_model.encode(list(texts), normalize_embeddings=True))
            return np.concatenate([tfidf, heuristic, embeddings], axis=1)

        return np.concatenate([tfidf, heuristic], axis=1)
