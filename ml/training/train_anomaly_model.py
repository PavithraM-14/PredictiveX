"""Train + evaluate the Isolation Forest anomaly model.

    python -m ml.training.train_anomaly_model [--models-dir models]

Writes models/anomaly_model.pkl and the measured test metrics into models/metrics.json.
"""
from __future__ import annotations

import argparse
import logging
import time
from pathlib import Path

import numpy as np

from ..anomaly_detection.model import AnomalyDetector
from ..config import ANOMALY_MODEL_FILE, DEFAULT_MODELS_DIR
from ..data_generation.dataset import ANOMALY_HEALTH_MIN, anomaly_table, dataset_summary, make_split
from ..evaluation.metrics import anomaly_metrics, recall_by_health_band, save_metrics
from ..preprocessing.features import ANOMALY_FEATURE_NAMES

log = logging.getLogger("train_anomaly")


def main(models_dir: Path = DEFAULT_MODELS_DIR, seed: int = 42) -> dict:
    t0 = time.time()
    train, val, test = (make_split(s) for s in ("train", "val", "test"))
    Xtr, ytr, htr, _ = anomaly_table(train)
    Xva, yva, hva, _ = anomaly_table(val)
    Xte, yte, hte, _ = anomaly_table(test)

    # novelty detection: the forest only ever sees healthy behaviour
    Xh = Xtr[htr == 0.0]
    log.info("Training IsolationForest on %d healthy frames (%d features)", len(Xh), Xh.shape[1])
    det = AnomalyDetector.fit(Xh, Xva, hva, seed=seed)

    pred = np.array([r.is_anomaly for r in det.predict_batch(Xte)], dtype=int)
    m = anomaly_metrics(yte, pred)
    m["detection_by_health_band"] = recall_by_health_band(hte, pred)
    m["false_alarm_rate_healthy"] = float(pred[hte == 0.0].mean())
    payload = {
        "model": "IsolationForest", "features": ANOMALY_FEATURE_NAMES,
        "label_definition": f"anomalous = simulated health index >= {ANOMALY_HEALTH_MIN}",
        "threshold_calibration": det.cal, "test": m, "hyperparameters": det.metadata,
        "data": {"source": "synthetic run-to-failure (ml/data_generation)",
                 "train": dataset_summary(train), "val": dataset_summary(val), "test": dataset_summary(test)},
        "training_seconds": round(time.time() - t0, 1),
        "caveat": "Measured on held-out SIMULATED machines; not evidence of accuracy on real equipment.",
    }
    models_dir = Path(models_dir)
    models_dir.mkdir(parents=True, exist_ok=True)
    det.save(models_dir / ANOMALY_MODEL_FILE)
    save_metrics(models_dir, "anomaly", payload)
    log.info("precision=%.3f recall=%.3f f1=%.3f  CM=%s", m["precision"], m["recall"], m["f1"], m["confusion_matrix"])
    return payload


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    ap = argparse.ArgumentParser()
    ap.add_argument("--models-dir", default=str(DEFAULT_MODELS_DIR))
    ap.add_argument("--seed", type=int, default=42)
    a = ap.parse_args()
    main(Path(a.models_dir), a.seed)
