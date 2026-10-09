"""Training / evaluation dataset builder.

Datasets are produced by the SAME generator the live simulator uses (ml.data_generation.degradation),
in three disjoint splits (different seeds and different simulated machines):

    train  - fit the models
    val    - calibrate score thresholds (anomaly) / select hyper-parameters
    test   - held-out numbers reported in the model analytics page

Labels
------
anomaly label : 1 once the machine's (simulated) health index has reached ANOMALY_HEALTH_MIN, else 0
RUL label     : frames until failure, capped at RUL_CAP_FRAMES; the healthy phase is labelled with the cap
"""
from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from ..config import RUL_CAP_FRAMES
from ..preprocessing.cleaning import clean_sequence
from ..preprocessing.features import anomaly_features, make_windows, rul_features
from .degradation import Run, generate_run

ANOMALY_HEALTH_MIN = 0.25  # health index at which behaviour counts as "abnormal" for evaluation

SPLITS = {
    #        seed  healthy degrading sudden
    "train": (1001, 60, 200, 50),
    "val": (2002, 15, 40, 10),
    "test": (3003, 20, 60, 15),
}


@dataclass
class CleanRun:
    run: Run
    z: np.ndarray            # cleaned (T, 6)
    rul: np.ndarray          # (T,) frames, capped
    anomaly: np.ndarray      # (T,) 0/1
    failure_index: int       # -1 if the run never fails


def label_run(run: Run) -> CleanRun:
    T = len(run.z)
    if run.onset < 0:
        rul = np.full(T, float(RUL_CAP_FRAMES))
        fail = -1
    else:
        # first frame where the machine is failed == first frame with health >= 1
        fail = int(np.argmax(run.health >= 1.0))
        t = np.arange(T)
        rul = np.where(t < run.onset, RUL_CAP_FRAMES, np.minimum(np.maximum(fail - t, 0), RUL_CAP_FRAMES)).astype(float)
    anomaly = (run.health >= ANOMALY_HEALTH_MIN).astype(int)
    return CleanRun(run, clean_sequence(run.z), rul, anomaly, fail)


def make_split(name: str) -> list[CleanRun]:
    seed, n_healthy, n_deg, n_sud = SPLITS[name]
    rng = np.random.default_rng(seed)
    runs = [generate_run(rng, "healthy") for _ in range(n_healthy)]
    runs += [generate_run(rng, "degrading") for _ in range(n_deg)]
    runs += [generate_run(rng, "sudden") for _ in range(n_sud)]
    return [label_run(r) for r in runs]


def anomaly_table(runs: list[CleanRun]):
    """-> X (n, 24), anomaly label (n,), health (n,), run id (n,)"""
    X = [anomaly_features(r.z) for r in runs]
    y = [r.anomaly for r in runs]
    h = [r.run.health for r in runs]
    rid = [np.full(len(r.z), i) for i, r in enumerate(runs)]
    return np.vstack(X), np.concatenate(y), np.concatenate(h), np.concatenate(rid)


def rul_table(runs: list[CleanRun], stride: int = 1, min_frames: int = 10):
    """-> X (n, 30), RUL frames (n,), run id (n,), frame index (n,)"""
    X, y, rid, tidx = [], [], [], []
    for i, r in enumerate(runs):
        f = rul_features(r.z)
        sel = np.arange(min_frames - 1, len(r.z), stride)
        X.append(f[sel]); y.append(r.rul[sel]); rid.append(np.full(len(sel), i)); tidx.append(sel)
    return np.vstack(X), np.concatenate(y), np.concatenate(rid), np.concatenate(tidx)


def rul_windows(runs: list[CleanRun], stride: int = 1, min_frames: int = 10):
    """Sequence version for the GRU -> W (n, 30, 6), RUL frames (n,)"""
    W, y = [], []
    for r in runs:
        w = make_windows(r.z)
        sel = np.arange(min_frames - 1, len(r.z), stride)
        W.append(w[sel]); y.append(r.rul[sel])
    return np.concatenate(W).astype(np.float32), np.concatenate(y).astype(np.float32)


def dataset_summary(runs: list[CleanRun]) -> dict:
    kinds = [r.run.meta.get("kind", "healthy") for r in runs]
    return {
        "runs": len(runs),
        "healthy_runs": kinds.count("healthy"), "degrading_runs": kinds.count("degrading"), "sudden_runs": kinds.count("sudden"),
        "frames": int(sum(len(r.z) for r in runs)),
        "anomalous_frames": int(sum(r.anomaly.sum() for r in runs)),
    }
