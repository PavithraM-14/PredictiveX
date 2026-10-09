"""Common interface for Remaining-Useful-Life models.

Any model (random-forest baseline, GRU, a future LSTM...) implements `RULModel`; the backend only
talks to this interface, so models can be swapped without touching the pipeline.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Protocol

import numpy as np


@dataclass
class RULPrediction:
    rul_frames: float        # point estimate (frames until failure, capped at RUL_CAP_FRAMES)
    low_frames: float        # lower end of the model's uncertainty band (10th percentile)
    high_frames: float       # upper end (90th percentile)
    confidence: float        # 0..1: 1 - band width / cap. Higher = ensemble members agree.
    at_cap: bool             # True when the estimate is at the "healthy horizon" cap


class RULModel(Protocol):
    name: str
    metadata: dict

    def predict_window(self, window: np.ndarray) -> RULPrediction:
        """window: (RUL_WINDOW, 6) cleaned z-space frames, oldest first."""
        ...

    def predict_windows(self, windows: np.ndarray) -> np.ndarray:
        """windows: (n, RUL_WINDOW, 6) -> (n,) point estimates in frames (for evaluation)."""
        ...

    def save(self, path) -> None: ...
