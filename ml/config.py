"""Constants shared by the simulator, training scripts and the live inference pipeline.

Every model works in *normal-range units* ("z-space"):

    z = (value - centre) / half_range,   centre = (normal_min + normal_max) / 2
                                         half_range = (normal_max - normal_min) / 2

so z in [-1, 1] means "inside the sensor's configured normal range" regardless of the
physical unit or machine type. This is the scaling step of the preprocessing pipeline.
"""
from __future__ import annotations

from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]

SENSOR_ORDER: tuple[str, ...] = ("temperature", "vibration", "pressure", "current", "speed", "load")
N_SENSORS = len(SENSOR_ORDER)
SENSOR_INDEX = {s: i for i, s in enumerate(SENSOR_ORDER)}

# --- preprocessing / feature windows (in frames) ---
ROLL_WINDOW = 10        # rolling statistics for the anomaly model
RUL_WINDOW = 30         # sequence length for the RUL model
MIN_WINDOW_FRAMES = 10  # inference starts once this many frames exist (edge-padded up to RUL_WINDOW)
Z_CLIP = 8.0            # physical-plausibility clip in z-space

# --- RUL definition ---
# RUL is learned in *frames* and converted to hours with HOURS_PER_FRAME at inference.
# Beyond RUL_CAP_FRAMES the machine is considered "healthy, far from failure" (common practice
# for piece-wise linear RUL targets); the API flags such values as capped.
RUL_CAP_FRAMES = 200

# --- artefact names (under MODELS_DIR) ---
ANOMALY_MODEL_FILE = "anomaly_model.pkl"
RUL_MODEL_FILE = "rul_model.pkl"          # scikit-learn baseline (default)
RUL_GRU_MODEL_FILE = "rul_model.keras"    # optional deep model
METRICS_FILE = "metrics.json"

DEFAULT_MODELS_DIR = REPO_ROOT / "models"
