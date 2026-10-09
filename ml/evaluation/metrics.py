"""Model evaluation helpers + persistence of the measured results (models/metrics.json).

Only numbers produced by these functions on held-out data are ever shown in the UI.
"""
from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
from sklearn.metrics import confusion_matrix, f1_score, precision_score, recall_score


def anomaly_metrics(y_true: np.ndarray, y_pred: np.ndarray) -> dict:
    tn, fp, fn, tp = confusion_matrix(y_true, y_pred, labels=[0, 1]).ravel()
    return {
        "precision": float(precision_score(y_true, y_pred, zero_division=0)),
        "recall": float(recall_score(y_true, y_pred, zero_division=0)),
        "f1": float(f1_score(y_true, y_pred, zero_division=0)),
        "confusion_matrix": {"tn": int(tn), "fp": int(fp), "fn": int(fn), "tp": int(tp)},
        "support": {"normal": int((y_true == 0).sum()), "anomalous": int((y_true == 1).sum())},
    }


def recall_by_health_band(health: np.ndarray, y_pred: np.ndarray, edges=(0.25, 0.4, 0.6, 0.8, 1.01)) -> list[dict]:
    out = []
    for lo, hi in zip(edges[:-1], edges[1:]):
        m = (health >= lo) & (health < hi)
        if m.any():
            out.append({"health_from": lo, "health_to": min(hi, 1.0), "frames": int(m.sum()),
                        "detected_fraction": float(y_pred[m].mean())})
    return out


def rul_metrics(y_true: np.ndarray, y_pred: np.ndarray, hours_per_frame: float = 1.0) -> dict:
    err = y_pred - y_true
    near = y_true < 50  # the operationally interesting region: failure within 50 frames
    def _mae(e): return float(np.mean(np.abs(e))) if len(e) else None
    def _rmse(e): return float(np.sqrt(np.mean(e ** 2))) if len(e) else None
    return {
        "mae_frames": _mae(err), "rmse_frames": _rmse(err),
        "mae_hours": _mae(err) * hours_per_frame, "rmse_hours": _rmse(err) * hours_per_frame,
        "mae_frames_near_failure": _mae(err[near]), "rmse_frames_near_failure": _rmse(err[near]),
        "n_eval": int(len(y_true)), "n_near_failure": int(near.sum()),
        "hours_per_frame_assumed": hours_per_frame,
    }


def load_metrics(models_dir: Path) -> dict:
    p = Path(models_dir) / "metrics.json"
    if not p.exists():
        return {}
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def save_metrics(models_dir: Path, key: str, payload: dict) -> None:
    models_dir = Path(models_dir)
    models_dir.mkdir(parents=True, exist_ok=True)
    data = load_metrics(models_dir)
    payload = {**payload, "evaluated_at": datetime.now(timezone.utc).isoformat()}
    data[key] = payload
    (models_dir / "metrics.json").write_text(json.dumps(data, indent=2), encoding="utf-8")
