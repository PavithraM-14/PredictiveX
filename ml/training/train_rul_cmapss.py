"""Reference benchmark: RUL model on the public NASA C-MAPSS turbofan dataset (FD001..FD004).

    1. Download "Turbofan Engine Degradation Simulation Data Set" (NASA Prognostics Data Repository:
       https://www.nasa.gov/intelligent-systems-division/discovery-and-systems-health/pcoe/pcoe-data-set-repository/)
       and unzip train_FD00x.txt, test_FD00x.txt, RUL_FD00x.txt into  data/raw/CMAPSS/
    2. python -m ml.training.train_rul_cmapss --subset FD001

This is an independent benchmark: C-MAPSS has 21 turbofan sensors, not the six industrial sensors
(temperature, vibration, pressure, current, speed, load) that the live pipeline monitors, so the resulting
model (models/rul_cmapss_forest.pkl) is NOT used by the live pipeline. It documents how the same RUL
methodology (windowed features -> regressor, capped piece-wise-linear target) performs on a standard,
externally-generated benchmark. Metrics: MAE, RMSE and the NASA asymmetric score on the official test set.
"""
from __future__ import annotations

import argparse
import logging
import time
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestRegressor

from ..config import DEFAULT_MODELS_DIR, REPO_ROOT
from ..evaluation.metrics import save_metrics
from ..preprocessing.features import _padded_windows, _slope

log = logging.getLogger("train_cmapss")
RAW_DIR = REPO_ROOT / "data" / "raw" / "CMAPSS"
COLS = ["unit", "cycle", "op1", "op2", "op3"] + [f"s{i}" for i in range(1, 22)]
RUL_CLIP = 125          # customary piece-wise linear cap for C-MAPSS
WINDOW = 30


def load(subset: str, raw_dir: Path = RAW_DIR):
    def read(name):
        p = raw_dir / name
        if not p.exists():
            raise FileNotFoundError(f"{p} not found - see the module docstring for where to get C-MAPSS")
        return pd.read_csv(p, sep=r"\s+", header=None, names=COLS, engine="python")

    train, test = read(f"train_{subset}.txt"), read(f"test_{subset}.txt")
    rul_true = pd.read_csv(raw_dir / f"RUL_{subset}.txt", header=None)[0].to_numpy(dtype=float)
    return train, test, rul_true


def features_for_unit(x: np.ndarray) -> np.ndarray:
    """(T, C) -> (T, 4*C) window features [last, mean, std, slope] per channel (edge-padded windows)."""
    win = _padded_windows(x, WINDOW)
    return np.concatenate([win[..., -1], win.mean(-1), win.std(-1), _slope(win)], axis=1)


def prepare(train: pd.DataFrame, test: pd.DataFrame):
    sensors = [c for c in COLS[5:]]
    # drop sensors that never change in the training data (no information), min-max scale on training statistics
    keep = [c for c in sensors if train[c].std() > 1e-9]
    lo, hi = train[keep].min(), train[keep].max()
    scale = lambda df: ((df[keep] - lo) / (hi - lo).replace(0, 1)).to_numpy()  # noqa: E731

    Xtr, ytr = [], []
    for _, g in train.groupby("unit"):
        Xtr.append(features_for_unit(scale(g)))
        ytr.append(np.minimum(g["cycle"].max() - g["cycle"].to_numpy(), RUL_CLIP))
    Xte = np.vstack([features_for_unit(scale(g))[-1] for _, g in test.groupby("unit")])  # last window of every test engine
    return np.vstack(Xtr), np.concatenate(ytr), Xte, keep


def nasa_score(err: np.ndarray) -> float:
    """Asymmetric PHM08 score: late predictions (pred > true) are penalised more."""
    return float(np.sum(np.where(err < 0, np.exp(-err / 13.0) - 1, np.exp(err / 10.0) - 1)))


def main(subset: str = "FD001", models_dir: Path = DEFAULT_MODELS_DIR, raw_dir: Path = RAW_DIR, seed: int = 42) -> dict:
    t0 = time.time()
    train, test, rul_true = load(subset, raw_dir)
    Xtr, ytr, Xte, keep = prepare(train, test)
    log.info("C-MAPSS %s: %d training windows, %d test engines, %d informative sensors", subset, len(Xtr), len(Xte), len(keep))
    rf = RandomForestRegressor(n_estimators=150, min_samples_leaf=10, max_features=0.5, n_jobs=-1, random_state=seed).fit(Xtr, ytr)
    pred = np.clip(rf.predict(Xte), 0, RUL_CLIP)
    true = np.minimum(rul_true, RUL_CLIP)  # same cap on the reference values
    err = pred - true
    err_raw = pred - rul_true  # against the official, uncapped test RUL (how most papers report it)
    res = {"mae_cycles": float(np.mean(np.abs(err))), "rmse_cycles": float(np.sqrt(np.mean(err ** 2))),
           "mae_cycles_uncapped_truth": float(np.mean(np.abs(err_raw))), "rmse_cycles_uncapped_truth": float(np.sqrt(np.mean(err_raw ** 2))),
           "nasa_score": nasa_score(err_raw), "n_test_engines": int(len(true))}
    payload = {"dataset": f"NASA C-MAPSS {subset}", "sensors_used": keep, "rul_clip": RUL_CLIP, "window": WINDOW,
               "model": "RandomForestRegressor", "test": res, "training_seconds": round(time.time() - t0, 1),
               "note": "Independent benchmark of the RUL method on a public dataset; not used by the live pipeline "
                       "(different sensor set)."}
    models_dir = Path(models_dir)
    models_dir.mkdir(parents=True, exist_ok=True)
    joblib.dump({"model": rf, "sensors": keep, "lo": lo_hi(train, keep)}, models_dir / "rul_cmapss_forest.pkl", compress=3)
    save_metrics(models_dir, f"rul_cmapss_{subset.lower()}", payload)
    log.info("C-MAPSS %s test: RMSE=%.2f (uncapped truth %.2f) MAE=%.2f NASA-score=%.0f", subset, res["rmse_cycles"],
             res["rmse_cycles_uncapped_truth"], res["mae_cycles"], res["nasa_score"])
    return payload


def lo_hi(train: pd.DataFrame, keep: list[str]) -> dict:
    return {"min": train[keep].min().to_dict(), "max": train[keep].max().to_dict()}


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    ap = argparse.ArgumentParser()
    ap.add_argument("--subset", default="FD001", choices=["FD001", "FD002", "FD003", "FD004"])
    ap.add_argument("--raw-dir", default=str(RAW_DIR))
    ap.add_argument("--models-dir", default=str(DEFAULT_MODELS_DIR))
    a = ap.parse_args()
    main(a.subset, Path(a.models_dir), Path(a.raw_dir))
