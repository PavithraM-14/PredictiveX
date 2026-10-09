"""Alert generation with de-duplication and escalation.

Rules (thresholds come from the admin-editable RuntimeConfig):
  anomaly_detected      anomaly model flags the machine for N consecutive frames
  high_risk             risk engine level HIGH or CRITICAL
  critical_rul          predicted RUL at/below the critical limit
  abnormal_<sensor>     a sensor is outside its normal range (or unstable) for N consecutive frames

De-duplication: for one (machine, alert_type, sensor) key a new alert is created only if there is
no open (unacknowledged) alert of equal or higher severity, and - after an acknowledgement - the
cooldown period has passed. A higher severity always escalates immediately.
"""
from __future__ import annotations

import logging
import time
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Alert, User
from ..schemas.config import AlertConfig
from ..schemas.prediction import AlertOut

logger = logging.getLogger(__name__)

RANK = {"MEDIUM": 1, "HIGH": 2, "CRITICAL": 3}
ANOMALY_TO_ALERT = {"WARNING": "MEDIUM", "HIGH": "HIGH", "CRITICAL": "CRITICAL"}


@dataclass
class Candidate:
    alert_type: str
    severity: str
    message: str
    recommendation: str
    sensor_type: str | None = None

    @property
    def key(self) -> tuple[str, str | None]:
        return (self.alert_type, self.sensor_type)


def sensor_severity(abs_z: float, cfg: AlertConfig) -> str | None:
    if abs_z >= cfg.sensor_critical_z:
        return "CRITICAL"
    if abs_z >= cfg.sensor_high_z:
        return "HIGH"
    if abs_z >= cfg.sensor_z_threshold:
        return "MEDIUM"
    return None


class AlertEngine:
    RECHECK_SECONDS = 15.0

    def __init__(self) -> None:
        # (machine_id, alert_type, sensor) -> (rank, monotonic time until which we skip the DB re-check)
        self._suppress: dict[tuple, tuple[int, float]] = {}

    def forget_machine(self, machine_id: int) -> None:
        for k in [k for k in self._suppress if k[0] == machine_id]:
            self._suppress.pop(k, None)

    def quick_filter(self, machine_id: int, cands: list[Candidate]) -> list[Candidate]:
        """Cheap in-memory pre-filter so a persistent condition doesn't hit the DB every frame."""
        now = time.monotonic()
        out = []
        for c in cands:
            hit = self._suppress.get((machine_id, *c.key))
            if hit and now < hit[1] and RANK[c.severity] <= hit[0]:
                continue
            out.append(c)
        return out

    def create_allowed(self, db: Session, machine_id: int, prediction_id: int | None, cands: list[Candidate],
                       cfg: AlertConfig, now: datetime) -> list[Alert]:
        created: list[Alert] = []
        for c in cands:
            q = select(Alert).where(Alert.machine_id == machine_id, Alert.alert_type == c.alert_type)
            q = q.where(Alert.sensor_type.is_(None)) if c.sensor_type is None else q.where(Alert.sensor_type == c.sensor_type)
            last = db.scalars(q.order_by(Alert.alert_id.desc()).limit(1)).first()
            allowed = True
            if last is not None:
                if not last.acknowledged:
                    allowed = RANK[c.severity] > RANK[last.severity]
                elif last.acknowledged_at and now - last.acknowledged_at < timedelta(minutes=cfg.cooldown_minutes):
                    allowed = RANK[c.severity] > RANK[last.severity]
            self._suppress[(machine_id, *c.key)] = (RANK[c.severity], time.monotonic() + self.RECHECK_SECONDS)
            if not allowed:
                continue
            alert = Alert(machine_id=machine_id, prediction_id=prediction_id, alert_type=c.alert_type,
                          sensor_type=c.sensor_type, severity=c.severity, message=c.message[:512],
                          recommendation=c.recommendation, created_at=now)
            db.add(alert)
            created.append(alert)
        if created:
            db.flush()
        return created


def alert_to_out(db: Session, alert: Alert, machine_name: str | None = None) -> AlertOut:
    out = AlertOut.model_validate(alert)
    out.machine_name = machine_name if machine_name is not None else (alert.machine.machine_name if alert.machine else None)
    if alert.acknowledged_by:
        u = db.get(User, alert.acknowledged_by)
        out.acknowledged_by_name = (u.full_name or u.username) if u else None
    return out
