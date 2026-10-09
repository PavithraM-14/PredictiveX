"""Baseline RUL model: random forest on window summary features.

This is the working default (fast, CPU-only, gives an uncertainty band from the spread of its
trees, supports SHAP). The GRU in gru.py is the deeper alternative behind the same interface.
"""
from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path

import joblib
import numpy as np
from sklearn.ensemble import RandomForestRegressor

from ..config import RUL_CAP_FRAMES
from ..preprocessing.features import RUL_FEATURE_NAMES, rul_features
from .base import RULPrediction


def _windows_to_features(windows: np.ndarray) -> np.ndarray:
    """(n, W, 6) -> (n, 30) using the same statistics as `rul_features` (last frame of each window)."""
    return np.vstack([rul_features(w, w.shape[0])[-1] for w in windows])


class ForestRULModel:
    name = "random_forest"

    def __init__(self, model: RandomForestRegressor, metadata: dict | None = None):
        self.model = model
        self.metadata = metadata or {}
        self.feature_names = list(RUL_FEATURE_NAMES)

    @classmethod
    def fit(cls, X: np.ndarray, y: np.ndarray, n_estimators: int = 80, seed: int = 42) -> "ForestRULModel":
        rf = RandomForestRegressor(
            n_estimators=n_estimators, min_samples_leaf=25, max_features=0.5, max_depth=20,
            n_jobs=-1, random_state=seed,
        )
        rf.fit(X, y)
        meta = {"algorithm": "RandomForestRegressor", "n_estimators": n_estimators, "min_samples_leaf": 25,
                "max_features": 0.5, "max_depth": 20, "train_rows": int(len(X)), "seed": seed,
                "trained_at": datetime.now(timezone.utc).isoformat()}
        return cls(rf, meta)

    def _tree_preds(self, X: np.ndarray) -> np.ndarray:
        return np.stack([t.predict(X) for t in self.model.estimators_], axis=0)  # (trees, n)

    def predict_features(self, X: np.ndarray) -> list[RULPrediction]:
        tp = np.clip(self._tree_preds(np.atleast_2d(X)), 0, RUL_CAP_FRAMES)
        mean = tp.mean(axis=0)
        lo, hi = np.percentile(tp, 10, axis=0), np.percentile(tp, 90, axis=0)
        return [
            RULPrediction(float(m), float(l), float(h), float(np.clip(1.0 - (h - l) / RUL_CAP_FRAMES, 0.0, 1.0)),
                          bool(m >= RUL_CAP_FRAMES - 1.0))
            for m, l, h in zip(mean, lo, hi)
        ]

    def predict_window(self, window: np.ndarray) -> RULPrediction:
        return self.predict_features(rul_features(window, window.shape[0])[-1])[0]

    def predict_windows(self, windows: np.ndarray) -> np.ndarray:
        return np.clip(self.model.predict(_windows_to_features(windows)), 0, RUL_CAP_FRAMES)

    def predict_feature_matrix(self, X: np.ndarray) -> np.ndarray:
        return np.clip(self.model.predict(X), 0, RUL_CAP_FRAMES)

    def save(self, path: str | Path) -> None:
        joblib.dump({"model": self.model, "metadata": self.metadata, "feature_names": self.feature_names}, path, compress=3)

    @classmethod
    def load(cls, path: str | Path) -> "ForestRULModel":
        d = joblib.load(path)
        return cls(d["model"], d.get("metadata"))
