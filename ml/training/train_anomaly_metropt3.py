"""Anomaly detection benchmark on REAL sensor data: MetroPT-3 (air-production-unit compressor of a metro train).

    1. Download the MetroPT-3 zip from the UCI repository (CC BY 4.0), unzip "MetroPT3(AirCompressor).csv" into data/raw/MetroPT3/
    2. python -m ml.training.train_anomaly_metropt3

Method (same family as the live pipeline: Isolation Forest on windowed statistics):
  * the 1.5 M readings are aggregated into 10-minute windows (mean/std/min/max of the 7 analog sensors, duty cycle of the
    8 digital signals);
  * TRAINING uses only data recorded BEFORE the first documented failure (time-based split, nothing from the test period);
  * the alarm threshold is the 99.5th percentile of the training scores - it is NOT tuned on the test period;
  * evaluation labels come from the four documented failure periods (air leaks, company reports published with the dataset).
    The dataset itself is unlabelled. 12 h before/after each failure are excluded from scoring (ambiguous ramp / repair).
A control-chart baseline (largest |z-score| of any feature) is scored the same way so the model's added value is visible.
"""
from __future__ import annotations

import argparse
import logging
import time
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import IsolationForest
from sklearn.metrics import average_precision_score, roc_auc_score

from ..config import DEFAULT_MODELS_DIR, REPO_ROOT
from ..evaluation.metrics import anomaly_metrics, save_metrics

log = logging.getLogger("train_metropt3")
CSV = REPO_ROOT / "data" / "raw" / "MetroPT3" / "MetroPT3(AirCompressor).csv"

# documented failures (UCI MetroPT-3 page): all "air leak"
FAILURES = [("2020-04-18 00:00", "2020-04-18 23:59"), ("2020-05-29 23:30", "2020-05-30 06:00"),
            ("2020-06-05 10:00", "2020-06-07 14:30"), ("2020-07-15 14:30", "2020-07-15 19:00")]
ANALOG = ["TP2", "TP3", "H1", "DV_pressure", "Reservoirs", "Oil_temperature", "Motor_current"]
DIGITAL = ["COMP", "DV_eletric", "Towers", "MPG", "LPS", "Pressure_switch", "Oil_level", "Caudal_impulses"]
WINDOW = "10min"
BUFFER = pd.Timedelta(hours=12)
CONSECUTIVE = 3          # an alarm needs 3 consecutive flagged windows (30 min), like the live alert persistence rule
THRESHOLD_Q = 0.995


def load(csv: Path) -> pd.DataFrame:
    if not csv.exists():
        raise FileNotFoundError(f"{csv} not found - see the module docstring")
    df = pd.read_csv(csv)
    df.columns = [c.strip() for c in df.columns]
    df = df.drop(columns=[c for c in df.columns if c.lower().startswith("unnamed")], errors="ignore")
    ts = next(c for c in df.columns if c.lower() == "timestamp")
    df[ts] = pd.to_datetime(df[ts])
    return df.set_index(ts).sort_index()


def windows(df: pd.DataFrame) -> pd.DataFrame:
    g = df.resample(WINDOW)
    parts = [getattr(g[ANALOG], f)().add_suffix(f"_{f}") for f in ("mean", "std", "min", "max")]
    parts.append(g[DIGITAL].mean().add_suffix("_duty"))
    out = pd.concat(parts, axis=1)
    return out.dropna()


def label(index: pd.DatetimeIndex):
    """(y, scored): y=1 inside a failure period; scored=False for the buffers around failures."""
    y = np.zeros(len(index), dtype=int)
    scored = np.ones(len(index), dtype=bool)
    for a, b in FAILURES:
        a, b = pd.Timestamp(a), pd.Timestamp(b)
        y[(index >= a) & (index <= b)] = 1
        scored[((index >= a - BUFFER) & (index < a)) | ((index > b) & (index <= b + BUFFER))] = False
    return y, scored


def alarms(flag: np.ndarray, index: pd.DatetimeIndex) -> list[pd.Timestamp]:
    """Times at which CONSECUTIVE flagged windows in a row were first reached (one per run)."""
    out, run = [], 0
    for i, f in enumerate(flag):
        run = run + 1 if f else 0
        if run == CONSECUTIVE:
            out.append(index[i])
    return out


def evaluate(score: np.ndarray, thr: float, index: pd.DatetimeIndex, y: np.ndarray, scored: np.ndarray) -> dict:
    pred = (score > thr).astype(int)
    m = anomaly_metrics(y[scored], pred[scored])
    m["roc_auc"] = float(roc_auc_score(y[scored], score[scored]))
    m["average_precision"] = float(average_precision_score(y[scored], score[scored]))
    al = alarms(pred.astype(bool), index)
    events = []
    for a, b in FAILURES:
        a, b = pd.Timestamp(a), pd.Timestamp(b)
        hit = [t for t in al if a - BUFFER <= t <= b]
        events.append({"start": str(a), "end": str(b), "detected": bool(hit),
                       "first_alarm": str(hit[0]) if hit else None,
                       "lead_hours_before_failure_start": float((a - hit[0]).total_seconds() / 3600) if hit else None})
    inside = lambda t: any(pd.Timestamp(a) - BUFFER <= t <= pd.Timestamp(b) + BUFFER for a, b in FAILURES)  # noqa: E731
    false_al = [t for t in al if not inside(t)]
    normal_days = float(((~y.astype(bool)) & scored).sum() * pd.Timedelta(WINDOW).total_seconds() / 86400)
    m["events"] = events
    m["events_detected"] = sum(e["detected"] for e in events)
    m["false_alarms"] = len(false_al)
    m["false_alarms_per_normal_day"] = len(false_al) / normal_days if normal_days else None
    return m


def main(models_dir: Path = DEFAULT_MODELS_DIR, csv: Path = CSV, seed: int = 42) -> dict:
    t0 = time.time()
    feats = windows(load(csv))
    first_fail = pd.Timestamp(FAILURES[0][0])
    train, test = feats[feats.index < first_fail - BUFFER], feats[feats.index >= first_fail - BUFFER]
    y, scored = label(test.index)
    log.info("windows: %d train (before first failure), %d test; %d failure windows, %d excluded as buffer",
             len(train), len(test), int(y.sum()), int((~scored).sum()))

    iso = IsolationForest(n_estimators=300, max_samples=256, random_state=seed, n_jobs=-1).fit(train.to_numpy())
    s_train, s_test = -iso.score_samples(train.to_numpy()), -iso.score_samples(test.to_numpy())
    thr = float(np.quantile(s_train, THRESHOLD_Q))

    mu, sd = train.mean(), train.std().replace(0, 1)
    z = lambda d: ((d - mu) / sd).abs().max(axis=1).to_numpy()  # noqa: E731
    b_train, b_test = z(train), z(test)
    b_thr = float(np.quantile(b_train, THRESHOLD_Q))

    payload = {
        "dataset": "MetroPT-3 (real metro-train compressor, Feb-Aug 2020; CC BY 4.0)",
        "labels": "4 documented failure periods (air leaks) from company reports; dataset itself is unlabelled",
        "split": f"train: before {first_fail - BUFFER} (healthy history only); test: after, nothing tuned on test",
        "window": WINDOW, "alarm_rule": f"{CONSECUTIVE} consecutive flagged windows", "threshold_quantile_on_train": THRESHOLD_Q,
        "n_train_windows": int(len(train)), "n_test_windows": int(len(test)), "features": int(train.shape[1]),
        "isolation_forest": evaluate(s_test, thr, test.index, y, scored),
        "baseline_control_chart": evaluate(b_test, b_thr, test.index, y, scored),
        "training_seconds": round(time.time() - t0, 1),
        "note": "Separate model trained on real data; the live pipeline's default model is trained on simulated data.",
    }
    models_dir = Path(models_dir)
    models_dir.mkdir(parents=True, exist_ok=True)
    joblib.dump({"model": iso, "threshold": thr, "columns": list(train.columns)}, models_dir / "anomaly_metropt3.pkl", compress=3)
    save_metrics(models_dir, "anomaly_metropt3", payload)
    for k in ("isolation_forest", "baseline_control_chart"):
        r = payload[k]
        log.info("%s: P=%.3f R=%.3f F1=%.3f AUC=%.3f events=%d/4 false alarms/day=%.2f", k, r["precision"], r["recall"], r["f1"],
                 r["roc_auc"], r["events_detected"], r["false_alarms_per_normal_day"] or 0)
    return payload


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    ap = argparse.ArgumentParser()
    ap.add_argument("--csv", default=str(CSV))
    ap.add_argument("--models-dir", default=str(DEFAULT_MODELS_DIR))
    a = ap.parse_args()
    main(Path(a.models_dir), Path(a.csv))
