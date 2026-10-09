"""Deep RUL model: GRU over the last RUL_WINDOW cleaned frames (Keras).

TensorFlow is an optional dependency (requirements-ml.txt). The rest of the system does not import
this module unless a trained models/rul_model.keras exists and RUL_BACKEND allows it.

Uncertainty band: Monte-Carlo dropout (dropout stays active at inference, `mc_samples` passes).
"""
from __future__ import annotations

import os
from datetime import datetime, timezone
from pathlib import Path

import numpy as np

from ..config import N_SENSORS, RUL_CAP_FRAMES, RUL_WINDOW
from .base import RULPrediction

os.environ.setdefault("TF_CPP_MIN_LOG_LEVEL", "2")


def _build(units: int = 48, dropout: float = 0.2):
    import keras
    from keras import layers

    inp = keras.Input(shape=(RUL_WINDOW, N_SENSORS))
    x = layers.GRU(units, return_sequences=False)(inp)
    x = layers.Dropout(dropout)(x)
    x = layers.Dense(32, activation="relu")(x)
    x = layers.Dropout(dropout)(x)
    out = layers.Dense(1, activation="sigmoid")(x)  # RUL / cap in [0, 1]
    model = keras.Model(inp, out)
    model.compile(optimizer=keras.optimizers.Adam(2e-3), loss=keras.losses.Huber(delta=0.15))
    return model


class GRURULModel:
    name = "gru"

    def __init__(self, model, metadata: dict | None = None, mc_samples: int = 12):
        self.model = model
        self.metadata = metadata or {}
        self.mc_samples = mc_samples

    @classmethod
    def fit(cls, Wtr, ytr, Wva, yva, epochs: int = 30, seed: int = 42, batch_size: int = 256):
        import keras

        keras.utils.set_random_seed(seed)
        model = _build()
        cb = [keras.callbacks.EarlyStopping(patience=5, restore_best_weights=True, monitor="val_loss")]
        hist = model.fit(Wtr, ytr / RUL_CAP_FRAMES, validation_data=(Wva, yva / RUL_CAP_FRAMES),
                         epochs=epochs, batch_size=batch_size, callbacks=cb, verbose=2)
        meta = {"algorithm": "GRU(48)+Dense(32)", "window": RUL_WINDOW, "train_rows": int(len(Wtr)), "seed": seed,
                "loss": "Huber", "trained_at": datetime.now(timezone.utc).isoformat()}
        return cls(model, meta), hist.history["loss"]

    def predict_windows(self, windows: np.ndarray) -> np.ndarray:
        p = self.model.predict(np.asarray(windows, dtype=np.float32), batch_size=1024, verbose=0)[:, 0]
        return np.clip(p * RUL_CAP_FRAMES, 0, RUL_CAP_FRAMES)

    def predict_window(self, window: np.ndarray) -> RULPrediction:
        x = np.repeat(np.asarray(window, dtype=np.float32)[None], self.mc_samples, axis=0)
        s = np.clip(self.model(x, training=True).numpy()[:, 0] * RUL_CAP_FRAMES, 0, RUL_CAP_FRAMES)
        m, lo, hi = float(s.mean()), float(np.percentile(s, 10)), float(np.percentile(s, 90))
        return RULPrediction(m, lo, hi, float(np.clip(1.0 - (hi - lo) / RUL_CAP_FRAMES, 0.0, 1.0)), m >= RUL_CAP_FRAMES - 1.0)

    def save(self, path: str | Path) -> None:
        self.model.save(str(path))

    @classmethod
    def load(cls, path: str | Path) -> "GRURULModel":
        import keras

        return cls(keras.models.load_model(str(path)))
