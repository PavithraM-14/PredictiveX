"""Read-side helpers that combine machine rows with their latest pipeline results."""
from __future__ import annotations

from typing import Iterable

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..models import Alert, Machine, MaintenanceLog, Prediction, Sensor, User
from ..schemas.machine import MachineOut
from . import live_state


def latest_predictions(db: Session, machine_ids: Iterable[int] | None = None) -> dict[int, Prediction]:
    sub = select(func.max(Prediction.prediction_id).label("pid")).group_by(Prediction.machine_id)
    if machine_ids is not None:
        sub = sub.where(Prediction.machine_id.in_(list(machine_ids)))
    rows = db.scalars(select(Prediction).where(Prediction.prediction_id.in_(sub.scalar_subquery()))).all()
    return {p.machine_id: p for p in rows}


def enrich_machines(db: Session, machines: list[Machine]) -> list[MachineOut]:
    if not machines:
        return []
    ids = [m.machine_id for m in machines]
    sensor_counts = dict(
        db.execute(select(Sensor.machine_id, func.count()).where(Sensor.machine_id.in_(ids)).group_by(Sensor.machine_id)).all()
    )
    open_alerts = dict(
        db.execute(
            select(Alert.machine_id, func.count())
            .where(Alert.machine_id.in_(ids), Alert.acknowledged.is_(False))
            .group_by(Alert.machine_id)
        ).all()
    )
    preds = latest_predictions(db, ids)
    # open work orders per machine: who is on it (newest first) and how many there are
    wo_rows = db.execute(
        select(MaintenanceLog.machine_id, MaintenanceLog.assigned_to_id, MaintenanceLog.log_id)
        .where(MaintenanceLog.machine_id.in_(ids), MaintenanceLog.status.in_(("scheduled", "in_progress")))
        .order_by(MaintenanceLog.log_id.desc())
    ).all()
    wo_count: dict[int, int] = {}
    wo_engineer: dict[int, int] = {}
    for mid, eng, _ in wo_rows:
        wo_count[mid] = wo_count.get(mid, 0) + 1
        if eng and mid not in wo_engineer:
            wo_engineer[mid] = eng
    eng_names = {}
    if wo_engineer:
        eng_names = {u.user_id: (u.full_name or u.username)
                     for u in db.scalars(select(User).where(User.user_id.in_(set(wo_engineer.values())))).all()}
    out: list[MachineOut] = []
    for m in machines:
        item = MachineOut.model_validate(m)
        item.sensor_count = sensor_counts.get(m.machine_id, 0)
        item.open_alerts = open_alerts.get(m.machine_id, 0)
        item.online = live_state.is_online(m.machine_id)
        item.last_reading_at = live_state.last_seen(m.machine_id)
        item.active_work_orders = wo_count.get(m.machine_id, 0)
        item.assigned_engineer_id = wo_engineer.get(m.machine_id)
        item.assigned_engineer_name = eng_names.get(item.assigned_engineer_id)
        p = preds.get(m.machine_id)
        if p:
            item.risk_level, item.risk_score = p.risk_level, p.risk_score
            item.rul_hours, item.rul_at_cap = p.rul_hours, p.rul_at_cap
            item.anomaly_severity = p.anomaly_severity
        out.append(item)
    return out
