"""Train + evaluate the RUL model(s).

    python -m ml.training.train_rul_model                 # random-forest baseline (default model)
    python -m ml.training.train_rul_model --gru           # additionally train the Keras GRU (needs tensorflow)

Artefacts: models/rul_model.pkl (baseline), models/rul_model.keras (GRU); metrics -> models/metrics.json
"""
from __future__ import annotations

import argparse
import logging
import time
from pathlib import Path

import numpy as np

from ..config import DEFAULT_MODELS_DIR, RUL_CAP_FRAMES, RUL_GRU_MODEL_FILE, RUL_MODEL_FILE
from ..data_generation.dataset import dataset_summary, make_split, rul_table, rul_windows
from ..evaluation.metrics import rul_metrics, save_metrics
from ..preprocessing.features import RUL_FEATURE_NAMES
from ..rul_prediction.forest import ForestRULModel

log = logging.getLogger("train_rul")


def _naive_baselines(y_true: np.ndarray, y_train: np.ndarray, hours: float) -> dict:
    """Reference numbers so the model's error can be judged against doing nothing clever."""
    return {"predict_train_mean": rul_metrics(y_true, np.full_like(y_true, y_train.mean()), hours),
            "predict_cap": rul_metrics(y_true, np.full_like(y_true, RUL_CAP_FRAMES), hours)}


def train_forest(train, val, test, models_dir: Path, hours_per_frame: float, seed: int) -> dict:
    Xtr, ytr, _, _ = rul_table(train, stride=2)
    Xva, yva, _, _ = rul_table(val)
    Xte, yte, _, _ = rul_table(test)
    log.info("Training RandomForest RUL on %d windows (%d features)", len(Xtr), Xtr.shape[1])
    t0 = time.time()
    model = ForestRULModel.fit(Xtr, ytr, seed=seed)
    val_m = rul_metrics(yva, model.predict_feature_matrix(Xva), hours_per_frame)
    test_m = rul_metrics(yte, model.predict_feature_matrix(Xte), hours_per_frame)
    model.metadata.update({"val_mae_frames": val_m["mae_frames"]})
    model.save(models_dir / RUL_MODEL_FILE)
    payload = {
        "model": "RandomForestRegressor (window features)", "features": RUL_FEATURE_NAMES,
        "target": f"RUL in frames, capped at {RUL_CAP_FRAMES} (healthy phase = cap)",
        "validation": val_m, "test": test_m, "naive_baselines_on_test": _naive_baselines(yte, ytr, hours_per_frame),
        "hyperparameters": model.metadata,
        "data": {"source": "synthetic run-to-failure (ml/data_generation)", "train": dataset_summary(train),
                 "val": dataset_summary(val), "test": dataset_summary(test)},
        "training_seconds": round(time.time() - t0, 1),
        "caveat": "Measured on held-out SIMULATED machines; not evidence of accuracy on real equipment.",
    }
    save_metrics(models_dir, "rul_forest", payload)
    log.info("RF   test MAE=%.1f frames RMSE=%.1f frames (near-failure MAE=%.1f)", test_m["mae_frames"],
             test_m["rmse_frames"], test_m["mae_frames_near_failure"] or -1)
    return payload


def train_gru(train, val, test, models_dir: Path, hours_per_frame: float, seed: int, epochs: int) -> dict:
    from ..rul_prediction.gru import GRURULModel  # imported lazily: tensorflow is optional

    Wtr, ytr = rul_windows(train, stride=2)
    Wva, yva = rul_windows(val, stride=2)
    Wte, yte = rul_windows(test)
    log.info("Training GRU on %d windows of shape %s", len(Wtr), Wtr.shape[1:])
    t0 = time.time()
    model, history = GRURULModel.fit(Wtr, ytr, Wva, yva, epochs=epochs, seed=seed)
    val_m = rul_metrics(yva, model.predict_windows(Wva), hours_per_frame)
    test_m = rul_metrics(yte, model.predict_windows(Wte), hours_per_frame)
    model.save(models_dir / RUL_GRU_MODEL_FILE)
    payload = {
        "model": "GRU (Keras)", "target": f"RUL in frames, capped at {RUL_CAP_FRAMES}",
        "validation": val_m, "test": test_m, "hyperparameters": model.metadata,
        "epochs_run": len(history), "training_seconds": round(time.time() - t0, 1),
        "caveat": "Measured on held-out SIMULATED machines; not evidence of accuracy on real equipment.",
    }
    save_metrics(models_dir, "rul_gru", payload)
    log.info("GRU  test MAE=%.1f frames RMSE=%.1f frames", test_m["mae_frames"], test_m["rmse_frames"])
    return payload


def main(models_dir: Path = DEFAULT_MODELS_DIR, hours_per_frame: float = 0.5, seed: int = 42,
         gru: bool = False, epochs: int = 30) -> None:
    models_dir = Path(models_dir)
    models_dir.mkdir(parents=True, exist_ok=True)
    train, val, test = (make_split(s) for s in ("train", "val", "test"))
    train_forest(train, val, test, models_dir, hours_per_frame, seed)
    if gru:
        train_gru(train, val, test, models_dir, hours_per_frame, seed, epochs)


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    ap = argparse.ArgumentParser()
    ap.add_argument("--models-dir", default=str(DEFAULT_MODELS_DIR))
    ap.add_argument("--hours-per-frame", type=float, default=0.5, help="only used to express metrics in hours")
    ap.add_argument("--seed", type=int, default=42)
    ap.add_argument("--gru", action="store_true")
    ap.add_argument("--epochs", type=int, default=30)
    a = ap.parse_args()
    main(Path(a.models_dir), a.hours_per_frame, a.seed, a.gru, a.epochs)
