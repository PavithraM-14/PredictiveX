"""SHAP explanations for the anomaly model.

`shap.TreeExplainer` attributes an Isolation-Forest score to the 24 input features. SHAP values are
expressed in average-path-length units where *shorter paths = more anomalous*, so a NEGATIVE SHAP
value pushes the sample towards "anomalous". We flip the sign so that positive == "drives the
anomaly", sum the four features that belong to one sensor, and normalise across drivers:

    shap_value    signed contribution of the sensor to the anomaly (path-length units)
    contribution  share of the total anomaly-driving contribution (0..1, sums to 1 over the drivers)
"""
from __future__ import annotations

import warnings
from dataclasses import dataclass

import numpy as np

from ..anomaly_detection.model import AnomalyDetector
from ..config import SENSOR_ORDER
from ..preprocessing.features import ANOMALY_FEATURE_NAMES, feature_kind, feature_sensor


@dataclass
class SensorFactor:
    sensor_type: str
    shap_value: float
    contribution: float
    dominant_feature: str      # e.g. "vibration_roll_std"
    dominant_kind: str         # value | roll_mean | roll_std | rate


class AnomalyExplainer:
    def __init__(self, detector: AnomalyDetector):
        import shap  # heavy import: only when explanations are needed

        self.detector = detector
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            self._explainer = shap.TreeExplainer(detector.model)
        self._sensor_cols = {s: [i for i, n in enumerate(ANOMALY_FEATURE_NAMES) if feature_sensor(n) == s] for s in SENSOR_ORDER}

    def explain(self, features: np.ndarray, top_k: int = 4, min_share: float = 0.03) -> list[SensorFactor]:
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            sv = np.asarray(self._explainer.shap_values(np.atleast_2d(features)))[0]
        push = -sv  # + => towards anomalous
        per_sensor = {s: float(push[cols].sum()) for s, cols in self._sensor_cols.items()}
        drivers = {s: v for s, v in per_sensor.items() if v > 0}
        total = sum(drivers.values())
        if total <= 0:
            return []
        out: list[SensorFactor] = []
        for s, v in sorted(drivers.items(), key=lambda kv: -kv[1]):
            share = v / total
            if share < min_share:
                continue
            cols = self._sensor_cols[s]
            best = cols[int(np.argmax(push[cols]))]
            out.append(SensorFactor(s, v, share, ANOMALY_FEATURE_NAMES[best], feature_kind(ANOMALY_FEATURE_NAMES[best])))
        return out[:top_k]
