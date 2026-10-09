"""Feature engineering shared by anomaly detection, RUL prediction and training.

All functions are stateless and operate on *cleaned z-space frames* (T, 6).

Anomaly features (per sensor, sensor-major layout, 4 x 6 = 24):
    value      - current cleaned value
    roll_mean  - moving average over ROLL_WINDOW frames
    roll_std   - rolling standard deviation over ROLL_WINDOW frames
    rate       - rate of change: least-squares slope per frame over ROLL_WINDOW

RUL features (per sensor, 5 x 6 = 30) over the last RUL_WINDOW frames:
    last, mean, std, slope, max

Windows shorter than the requested length are edge-padded with the first available frame, in
training and in production alike, so both see identical feature values.
"""
from __future__ import annotations

import numpy as np
from numpy.lib.stride_tricks import sliding_window_view

from ..config import N_SENSORS, ROLL_WINDOW, RUL_WINDOW, SENSOR_ORDER

ANOMALY_KINDS = ("value", "roll_mean", "roll_std", "rate")
ANOMALY_FEATURE_NAMES: list[str] = [f"{s}_{k}" for s in SENSOR_ORDER for k in ANOMALY_KINDS]
RUL_KINDS = ("last", "mean", "std", "slope", "max")
RUL_FEATURE_NAMES: list[str] = [f"{s}_{k}" for s in SENSOR_ORDER for k in RUL_KINDS]


def feature_sensor(feature_name: str) -> str:
    """'vibration_roll_std' -> 'vibration'"""
    for s in SENSOR_ORDER:
        if feature_name.startswith(s + "_"):
            return s
    raise KeyError(feature_name)


def feature_kind(feature_name: str) -> str:
    return feature_name.split("_", 1)[1]


def _padded_windows(z: np.ndarray, w: int) -> np.ndarray:
    """(T, 6) -> (T, 6, w): window ending at each t, edge-padded at the start."""
    z = np.asarray(z, dtype=float)
    pad = np.repeat(z[:1], w - 1, axis=0)
    zp = np.concatenate([pad, z], axis=0)
    return sliding_window_view(zp, w, axis=0)  # (T, 6, w)


def _slope(win: np.ndarray) -> np.ndarray:
    w = win.shape[-1]
    x = np.arange(w, dtype=float) - (w - 1) / 2.0
    return (win * x).sum(axis=-1) / (x ** 2).sum()


def anomaly_features(z: np.ndarray, roll: int = ROLL_WINDOW) -> np.ndarray:
    """Features for every frame of a (T, 6) sequence -> (T, 24)."""
    win = _padded_windows(z, roll)
    feats = np.stack([win[..., -1], win.mean(-1), win.std(-1), _slope(win)], axis=-1)  # (T, 6, 4)
    return feats.reshape(len(z), N_SENSORS * len(ANOMALY_KINDS))


def anomaly_features_last(hist: np.ndarray, roll: int = ROLL_WINDOW) -> np.ndarray:
    return anomaly_features(hist[-roll:], roll)[-1]


def make_window(hist: np.ndarray, w: int = RUL_WINDOW) -> np.ndarray:
    """Last `w` frames as a (w, 6) sequence for sequence models, edge-padded when shorter."""
    hist = np.asarray(hist, dtype=float)[-w:]
    if len(hist) < w:
        hist = np.concatenate([np.repeat(hist[:1], w - len(hist), axis=0), hist], axis=0)
    return hist


def make_windows(z: np.ndarray, w: int = RUL_WINDOW) -> np.ndarray:
    """All windows of a run -> (T, w, 6) (used to train / evaluate the GRU)."""
    return np.transpose(_padded_windows(z, w), (0, 2, 1))


def rul_features(z: np.ndarray, w: int = RUL_WINDOW) -> np.ndarray:
    """Window summary features for every frame of a (T, 6) sequence -> (T, 30)."""
    win = _padded_windows(z, w)
    feats = np.stack([win[..., -1], win.mean(-1), win.std(-1), _slope(win), win.max(-1)], axis=-1)
    return feats.reshape(len(z), N_SENSORS * len(RUL_KINDS))


def rul_features_last(hist: np.ndarray, w: int = RUL_WINDOW) -> np.ndarray:
    return rul_features(hist[-w:], w)[-1]
