"""Analysis pipeline: one call per completed sensor frame.

    frame -> anomaly detection -> RUL prediction -> risk engine -> SHAP explanation
          -> recommendation -> persistence (throttled) -> alerts -> WebSocket push

Everything a machine shows in the dashboard is computed here from real model outputs.
"""
from __future__ import annotations

import logging
import time
from collections import deque
from dataclasses import dataclass, field
from typing import Callable

import numpy as np

from .. import database
from ..config import Settings, get_settings
from ..ml.registry import ModelRegistry
from ..models import AlertFactor, Machine, Prediction
from . import config_store
from .alerts import ANOMALY_TO_ALERT, AlertEngine, Candidate, alert_to_out, sensor_severity
from .recommendation import ACTIONS, GENERIC, describe_factor, recommend, sensor_state
from .risk import assess
from .sensor_cache import sensor_cache
from ml.config import MIN_WINDOW_FRAMES, RUL_CAP_FRAMES, SENSOR_INDEX, SENSOR_ORDER
from ml.preprocessing.cleaning import Frame
from ml.preprocessing.features import ANOMALY_FEATURE_NAMES, anomaly_features_last, make_window

logger = logging.getLogger(__name__)


@dataclass
class MachineRuntime:
    raw_ema: float | None = None
    rul_hist: deque = field(default_factory=lambda: deque(maxlen=3))
    last_level: str | None = None
    last_severity: str | None = None
    last_store: float = 0.0
    anomaly_streak: int = 0
    sensor_streak: dict[str, int] = field(default_factory=dict)


class AnalysisPipeline:
    def __init__(self, registry: ModelRegistry, publish: Callable[[dict], None] | None = None,
                 settings: Settings | None = None):
        self.registry = registry
        self.publish = publish or (lambda _m: None)
        self.s = settings or get_settings()
        self.alerts = AlertEngine()
        self._state: dict[int, MachineRuntime] = {}
        self._names: dict[int, str] = {}
        self._names_version = -1
        self.stats = {"predictions": 0, "stored": 0, "alerts": 0}

    # ------------------------------------------------------------------ helpers
    def reset_machine(self, machine_id: int) -> None:
        self._state.pop(machine_id, None)
        self.alerts.forget_machine(machine_id)

    def _machine_name(self, machine_id: int) -> str:
        if self._names_version != sensor_cache.version or machine_id not in self._names:
            with database.SessionLocal() as db:
                self._names = {m.machine_id: m.machine_name for m in db.query(Machine.machine_id, Machine.machine_name).all()}
            self._names_version = sensor_cache.version
        return self._names.get(machine_id, f"Machine {machine_id}")

    # ------------------------------------------------------------------ main entry
    def analyze(self, machine_id: int, frame: Frame, history: np.ndarray) -> None:
        reg = self.registry
        if not (reg.ready and self.s.inference_enabled) or len(history) == 0:
            return
        if len(history) < MIN_WINDOW_FRAMES:  # warm-up: rolling statistics need a filled window
            self.publish({"type": "warmup", "machine_id": machine_id, "frames": int(len(history)), "needed": MIN_WINDOW_FRAMES})
            return
        cfg = config_store.get_config()
        st = self._state.setdefault(machine_id, MachineRuntime())
        infos = {i.sensor_type: i for i in sensor_cache.for_machine(machine_id) if i.active}
        hpf = self.s.hours_per_frame
        name = self._machine_name(machine_id)

        # 1) anomaly detection (score smoothed over consecutive frames to suppress flicker)
        feats = anomaly_features_last(history)
        raw = float(reg.anomaly.raw_scores(feats)[0])
        st.raw_ema = raw if st.raw_ema is None else 0.5 * st.raw_ema + 0.5 * raw
        anomaly = reg.anomaly.from_raw(st.raw_ema)

        # 2) remaining useful life
        rul_h = rul_lo = rul_hi = conf = None
        at_cap = False
        if reg.rul is not None and len(history) >= MIN_WINDOW_FRAMES:
            p = reg.rul.predict_window(make_window(history))
            st.rul_hist.append(p)
            med = float(np.median([x.rul_frames for x in st.rul_hist]))
            rul_h, rul_lo, rul_hi = med * hpf, p.low_frames * hpf, p.high_frames * hpf
            conf, at_cap = p.confidence, med >= RUL_CAP_FRAMES - 1.0

        # 3) risk
        cfg_mask = np.array([s in infos for s in SENSOR_ORDER])
        risk = assess(anomaly.anomaly_score, rul_h, conf, at_cap, frame.z, cfg_mask, RUL_CAP_FRAMES * hpf, cfg.risk,
                      anomaly_flag=anomaly.is_anomaly)

        # 4) explanation (SHAP) - only when there is something to explain
        factors: list[dict] = []
        if reg.explainer is not None and (anomaly.is_anomaly or risk.level != "LOW"):
            for f in reg.explainer.explain(feats):
                i, info = SENSOR_INDEX[f.sensor_type], infos.get(f.sensor_type)
                z = float(frame.z[i])
                state = sensor_state(z, f.dominant_kind)
                value = frame.raw.get(f.sensor_type)
                factors.append({
                    "sensor_type": f.sensor_type, "feature_name": f.dominant_feature, "shap_value": f.shap_value,
                    "contribution": f.contribution, "direction": state, "observed_value": value, "z_score": z,
                    "description": describe_factor(f.sensor_type, state, value, info.unit if info else "",
                                                  info.normal_min if info else None, info.normal_max if info else None),
                })

        # 5) recommendation
        rec = recommend(risk.level, [{"sensor_type": f["sensor_type"], "state": f["direction"]} for f in factors], rul_h, at_cap)

        # 6) alert candidates
        acfg = cfg.alerts
        cands = self._candidates(machine_id, name, st, frame, feats, infos, anomaly, risk, rul_h, at_cap, cfg, rec.text)

        # 7) persistence (throttled) + alerts
        changed = anomaly.severity != st.last_severity or risk.level != st.last_level
        due = time.monotonic() - st.last_store >= self.s.prediction_store_seconds
        cands = self.alerts.quick_filter(machine_id, cands)
        prediction_id, new_alerts = None, []
        if due or changed or cands:
            with database.SessionLocal() as db:
                row = Prediction(
                    machine_id=machine_id, timestamp=frame.timestamp,
                    anomaly_score=anomaly.anomaly_score, is_anomaly=anomaly.is_anomaly, anomaly_severity=anomaly.severity,
                    rul_hours=rul_h, rul_confidence=conf, rul_at_cap=at_cap,
                    risk_score=risk.risk_score, risk_level=risk.level, recommended_action=rec.text,
                    snapshot={
                        "values": frame.raw, "z": {SENSOR_ORDER[i]: round(float(v), 3) for i, v in enumerate(frame.z) if SENSOR_ORDER[i] in infos},
                        "spikes_removed": frame.spikes, "missing": frame.missing, "anomaly_raw": round(st.raw_ema, 4),
                        "rul_band_hours": [rul_lo, rul_hi], "rul_model": getattr(reg.rul, "name", None),
                        "risk_parts": {"anomaly": risk.anomaly_risk, "rul": risk.rul_risk, "deviation": risk.deviation_risk},
                        "risk_reasons": risk.reasons, "suggested_action_type": rec.action_type,
                    },
                )
                db.add(row)
                db.flush()
                for f in factors:
                    db.add(AlertFactor(prediction_id=row.prediction_id, **f))
                created = self.alerts.create_allowed(db, machine_id, row.prediction_id, cands, acfg, frame.timestamp)
                db.commit()
                prediction_id = row.prediction_id
                new_alerts = [alert_to_out(db, a, name) for a in created]
            st.last_store = time.monotonic()
            self.stats["stored"] += 1
        st.last_severity, st.last_level = anomaly.severity, risk.level
        self.stats["predictions"] += 1

        # 8) push to dashboards
        self.publish({
            "type": "prediction", "machine_id": machine_id, "machine_name": name, "prediction_id": prediction_id,
            "timestamp": frame.timestamp, "anomaly_score": anomaly.anomaly_score, "is_anomaly": anomaly.is_anomaly,
            "anomaly_severity": anomaly.severity, "rul_hours": rul_h, "rul_low_hours": rul_lo, "rul_high_hours": rul_hi,
            "rul_confidence": conf, "rul_at_cap": at_cap, "risk_score": risk.risk_score, "risk_level": risk.level,
            "recommended_action": rec.text, "factors": factors,
            "values": frame.raw, "z": {SENSOR_ORDER[i]: float(v) for i, v in enumerate(frame.z) if SENSOR_ORDER[i] in infos},
        })
        for a in new_alerts:
            self.stats["alerts"] += 1
            logger.warning("ALERT %s %s: %s", a.severity, a.alert_type, a.message)
            self.publish({"type": "alert", "alert": a.model_dump(mode="json")})

    # ------------------------------------------------------------------ alert rules
    def _candidates(self, machine_id, name, st, frame, feats, infos, anomaly, risk, rul_h, at_cap, cfg, rec_text):
        acfg, out = cfg.alerts, []
        st.anomaly_streak = st.anomaly_streak + 1 if anomaly.is_anomaly else 0
        rul_txt = f", predicted RUL ~{rul_h:.0f} h" if rul_h is not None and not at_cap else ""

        if st.anomaly_streak >= acfg.anomaly_min_frames and anomaly.severity in ANOMALY_TO_ALERT:
            out.append(Candidate("anomaly_detected", ANOMALY_TO_ALERT[anomaly.severity],
                                 f"Anomalous behaviour detected on {name} (anomaly score {anomaly.anomaly_score:.2f}, {anomaly.severity})",
                                 rec_text))
        if risk.level in ("HIGH", "CRITICAL"):
            out.append(Candidate("high_risk", risk.level, f"{risk.level} RISK on {name}: risk score {risk.risk_score:.2f}{rul_txt}", rec_text))
        if rul_h is not None and not at_cap and rul_h <= cfg.risk.critical_rul_hours:
            out.append(Candidate("critical_rul", "CRITICAL",
                                 f"Critical remaining useful life on {name}: ~{rul_h:.0f} h (limit {cfg.risk.critical_rul_hours:.0f} h)", rec_text))

        for st_name, info in infos.items():
            i = SENSOR_INDEX[st_name]
            z = float(frame.z[i])
            sev = sensor_severity(abs(z), acfg)
            std = float(feats[ANOMALY_FEATURE_NAMES.index(f"{st_name}_roll_std")])
            unstable = std >= acfg.instability_std_threshold
            if sev or unstable:
                st.sensor_streak[st_name] = st.sensor_streak.get(st_name, 0) + 1
            else:
                st.sensor_streak[st_name] = 0
            if st.sensor_streak[st_name] >= acfg.persistence_frames:
                state = "unstable" if (unstable and not sev) else ("low" if z < 0 else "high")
                desc = describe_factor(st_name, state, frame.raw.get(st_name), info.unit, info.normal_min, info.normal_max)
                out.append(Candidate(f"abnormal_{st_name}", sev or "MEDIUM", f"Abnormal {st_name} on {name}: {desc}",
                                     ACTIONS.get((st_name, state), GENERIC) + ".", sensor_type=st_name))
        return out
