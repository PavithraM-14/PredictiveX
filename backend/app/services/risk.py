"""Risk engine: the decision layer that fuses model outputs into one risk assessment.

Inputs   anomaly score (0..1, smoothed), predicted RUL (+ confidence), sensor deviations
Output   risk score (0..1), level LOW/MEDIUM/HIGH/CRITICAL

    anomaly_risk   = anomaly_score
    rul_risk       = 1 - rul_hours / horizon_hours            (0 at the healthy horizon, 1 at zero RUL)
                     scaled by (0.6 + 0.4 * confidence)        (unsure RUL estimates count for less)
    deviation_risk = clip((max|z| - 1) / 2, 0, 1)              (0 while inside normal range, 1 at 3 half-ranges out)
    risk_score     = weighted mean with the configured weights (weights of unavailable inputs are dropped)

RUL safety overrides (RUL <= high/critical limit) force a minimum level, but only when corroborated by the
anomaly model or by a sensor being outside its normal range.
Level thresholds and the RUL-based safety overrides come from the admin-editable RuntimeConfig.
"""
from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from ..schemas.config import RiskConfig

LEVELS = ("LOW", "MEDIUM", "HIGH", "CRITICAL")


@dataclass
class RiskAssessment:
    risk_score: float
    level: str
    anomaly_risk: float
    rul_risk: float | None
    deviation_risk: float
    reasons: list[str]


def level_rank(level: str) -> int:
    return LEVELS.index(level)


def assess(anomaly_score: float, rul_hours: float | None, rul_confidence: float | None, rul_at_cap: bool,
           z_last: np.ndarray, observed_mask: np.ndarray, horizon_hours: float, cfg: RiskConfig,
           anomaly_flag: bool = True) -> RiskAssessment:
    w = cfg.weights
    reasons: list[str] = []
    active_z = np.abs(z_last[observed_mask]) if observed_mask.any() else np.zeros(1)
    max_z = float(active_z.max())
    dev_risk = float(np.clip((max_z - 1.0) / 2.0, 0.0, 1.0))

    parts, weights = [anomaly_score, dev_risk], [w.anomaly, w.deviation]
    rul_risk = None
    if rul_hours is not None:
        rul_risk = float(np.clip(1.0 - rul_hours / horizon_hours, 0.0, 1.0))
        conf = 1.0 if rul_confidence is None else float(rul_confidence)
        parts.append(rul_risk * (0.6 + 0.4 * conf))
        weights.append(w.rul)
    wsum = sum(weights)
    score = float(sum(p * wt for p, wt in zip(parts, weights)) / wsum) if wsum > 0 else 0.0

    level = "CRITICAL" if score >= cfg.critical_threshold else "HIGH" if score >= cfg.high_threshold \
        else "MEDIUM" if score >= cfg.medium_threshold else "LOW"

    # RUL safety overrides: a short remaining life must never be reported as low risk. To avoid acting on a
    # lone model estimate, they require corroboration: the anomaly model flags the machine, or a sensor is
    # outside its normal range.
    corroborated = anomaly_flag or max_z > 1.0
    if rul_hours is not None and not rul_at_cap and corroborated:
        if rul_hours <= cfg.critical_rul_hours and level_rank(level) < level_rank("CRITICAL"):
            level = "CRITICAL"
            reasons.append(f"predicted RUL {rul_hours:.0f} h is below the critical limit ({cfg.critical_rul_hours:.0f} h)")
        elif rul_hours <= cfg.high_rul_hours and level_rank(level) < level_rank("HIGH"):
            level = "HIGH"
            reasons.append(f"predicted RUL {rul_hours:.0f} h is below the high-risk limit ({cfg.high_rul_hours:.0f} h)")
    floor = {"LOW": 0.0, "MEDIUM": cfg.medium_threshold, "HIGH": cfg.high_threshold, "CRITICAL": cfg.critical_threshold}[level]
    return RiskAssessment(max(score, floor), level, float(anomaly_score), rul_risk, dev_risk, reasons)
