"""Isolation-Forest anomaly detector with data-driven score calibration.

Training is *novelty detection*: the forest sees healthy frames only. Raw scores are then mapped to
a 0..1 anomaly score and to severity levels using score distributions measured on a validation
split -- nothing is an arbitrary constant:

    lo  = median raw score of healthy validation frames   -> anomaly_score 0
    thr = 99th percentile of healthy validation frames    -> is_anomaly threshold (~1% false alarms)
    hi  = 95th percentile of clearly-faulty validation frames (health >= 0.7) -> anomaly_score 1

    anomaly_score = clip((raw - lo) / (hi - lo), 0, 1)
    severity: NORMAL below thr; WARNING/HIGH/CRITICAL = equal thirds of the span thr..hi
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path

import joblib
import numpy as np
from sklearn.ensemble import IsolationForest

from ..preprocessing.features import ANOMALY_FEATURE_NAMES

SEVERITIES = ("NORMAL", "WARNING", "HIGH", "CRITICAL")


@dataclass
class AnomalyResult:
    anomaly_score: float
    raw_score: float
    is_anomaly: bool
    severity: str


class AnomalyDetector:
    def __init__(self, model: IsolationForest, calibration: dict, metadata: dict | None = None):
        self.model = model
        self.cal = calibration
        self.metadata = metadata or {}
        self.feature_names = list(ANOMALY_FEATURE_NAMES)

    # -------------------------------------------------------------- training
    @classmethod
    def fit(cls, X_healthy: np.ndarray, X_val: np.ndarray, health_val: np.ndarray,
            n_estimators: int = 200, max_samples: int = 1024, seed: int = 42) -> "AnomalyDetector":
        model = IsolationForest(n_estimators=n_estimators, max_samples=min(max_samples, len(X_healthy)),
                                contamination="auto", random_state=seed, n_jobs=-1)
        model.fit(X_healthy)
        raw = -model.score_samples(X_val)
        healthy = raw[health_val == 0.0]
        faulty = raw[health_val >= 0.7]
        lo = float(np.percentile(healthy, 50))
        thr = float(np.percentile(healthy, 99))
        hi = float(np.percentile(faulty, 95)) if len(faulty) else thr * 1.5
        if hi <= thr:
            hi = thr + max(1e-3, 0.5 * (thr - lo))
        cal = {"lo": lo, "threshold": thr, "hi": hi,
               "severity_cuts": [thr, thr + (hi - thr) / 3.0, thr + 2.0 * (hi - thr) / 3.0]}
        meta = {
            "algorithm": "IsolationForest", "n_estimators": n_estimators, "max_samples": model.max_samples_,
            "n_features": X_healthy.shape[1], "train_rows": int(len(X_healthy)), "seed": seed,
            "trained_at": datetime.now(timezone.utc).isoformat(),
        }
        return cls(model, cal, meta)

    # -------------------------------------------------------------- inference
    def raw_scores(self, X: np.ndarray) -> np.ndarray:
        return -self.model.score_samples(np.atleast_2d(X))

    def from_raw(self, raw: float) -> AnomalyResult:
        c = self.cal
        score = float(np.clip((raw - c["lo"]) / (c["hi"] - c["lo"]), 0.0, 1.0))
        cuts = c["severity_cuts"]
        sev = 0 if raw < cuts[0] else 1 if raw < cuts[1] else 2 if raw < cuts[2] else 3
        return AnomalyResult(score, float(raw), raw >= c["threshold"], SEVERITIES[sev])

    def predict(self, x: np.ndarray) -> AnomalyResult:
        return self.from_raw(float(self.raw_scores(x)[0]))

    def predict_batch(self, X: np.ndarray) -> list[AnomalyResult]:
        return [self.from_raw(float(r)) for r in self.raw_scores(X)]

    # -------------------------------------------------------------- persistence
    def save(self, path: str | Path) -> None:
        joblib.dump({"model": self.model, "calibration": self.cal, "metadata": self.metadata,
                     "feature_names": self.feature_names}, path, compress=3)

    @classmethod
    def load(cls, path: str | Path) -> "AnomalyDetector":
        d = joblib.load(path)
        return cls(d["model"], d["calibration"], d.get("metadata"))
