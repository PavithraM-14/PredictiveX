"""Loads trained model artefacts once and exposes them to the pipeline.

Nothing is faked: if an artefact is missing the corresponding capability is simply reported as
unavailable (API /models/status) and no predictions are produced from it.
"""
from __future__ import annotations

import logging
import threading
from pathlib import Path

from ml.anomaly_detection.model import AnomalyDetector
from ml.config import ANOMALY_MODEL_FILE, RUL_GRU_MODEL_FILE, RUL_MODEL_FILE
from ml.evaluation.metrics import load_metrics
from ml.rul_prediction.forest import ForestRULModel

logger = logging.getLogger(__name__)


class ModelRegistry:
    def __init__(self, models_dir: Path, rul_backend: str = "auto"):
        self.models_dir = Path(models_dir)
        self.rul_backend = rul_backend
        self.anomaly: AnomalyDetector | None = None
        self.rul = None
        self.explainer = None
        self.errors: dict[str, str] = {}
        self._lock = threading.Lock()

    # ---------------------------------------------------------------- loading
    def load(self) -> None:
        with self._lock:
            self.errors.clear()
            self._load_anomaly()
            self._load_rul()

    def _load_anomaly(self) -> None:
        p = self.models_dir / ANOMALY_MODEL_FILE
        self.anomaly, self.explainer = None, None
        if not p.exists():
            self.errors["anomaly"] = f"{p.name} not found - run: python -m ml.training.train_anomaly_model"
            logger.warning(self.errors["anomaly"])
            return
        try:
            self.anomaly = AnomalyDetector.load(p)
            from ml.explainability.shap_explainer import AnomalyExplainer

            self.explainer = AnomalyExplainer(self.anomaly)
            logger.info("Anomaly model + SHAP explainer loaded")
        except Exception as exc:  # noqa: BLE001
            self.errors["anomaly"] = f"failed to load anomaly model: {exc}"
            logger.exception("Anomaly model load failed")

    def _load_rul(self) -> None:
        self.rul = None
        forest_p, gru_p = self.models_dir / RUL_MODEL_FILE, self.models_dir / RUL_GRU_MODEL_FILE
        want = self.rul_backend
        metrics = load_metrics(self.models_dir)

        def val_mae(key: str) -> float:
            try:
                return float(metrics[key]["validation"]["mae_frames"])
            except (KeyError, TypeError, ValueError):
                return float("inf")

        use_gru = gru_p.exists() and (want == "gru" or (want == "auto" and val_mae("rul_gru") < val_mae("rul_forest")))
        if use_gru:
            try:
                from ml.rul_prediction.gru import GRURULModel

                self.rul = GRURULModel.load(gru_p)
                logger.info("RUL model: GRU")
                return
            except Exception as exc:  # noqa: BLE001 - tensorflow optional / broken
                logger.warning("GRU RUL model unavailable (%s) - falling back to random forest", exc)
        if forest_p.exists():
            try:
                self.rul = ForestRULModel.load(forest_p)
                logger.info("RUL model: random forest")
                return
            except Exception as exc:  # noqa: BLE001
                self.errors["rul"] = f"failed to load RUL model: {exc}"
                logger.exception("RUL model load failed")
        else:
            self.errors["rul"] = f"{forest_p.name} not found - run: python -m ml.training.train_rul_model"
            logger.warning(self.errors["rul"])

    # ---------------------------------------------------------------- status
    @property
    def ready(self) -> bool:
        return self.anomaly is not None

    def status(self) -> dict:
        return {
            "models_dir": str(self.models_dir),
            "anomaly": {"loaded": self.anomaly is not None, "algorithm": "IsolationForest",
                        "metadata": self.anomaly.metadata if self.anomaly else None,
                        "calibration": self.anomaly.cal if self.anomaly else None},
            "rul": {"loaded": self.rul is not None, "algorithm": getattr(self.rul, "name", None),
                    "metadata": self.rul.metadata if self.rul else None},
            "explainability": {"loaded": self.explainer is not None, "method": "SHAP TreeExplainer"},
            "errors": self.errors,
        }
