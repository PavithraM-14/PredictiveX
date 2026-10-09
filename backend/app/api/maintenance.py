from __future__ import annotations

import logging
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from ..database import get_db, utcnow
from ..models import Alert, Machine, MaintenanceLog, User
from ..schemas.maintenance import MaintenanceCreate, MaintenanceOut, MaintenanceUpdate
from ..services import live_state
from ..websocket.manager import manager
from .deps import check_machine_access, get_current_user
from .predictions import _utc

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/maintenance", tags=["maintenance"])


def to_out(db: Session, rows: list[MaintenanceLog]) -> list[MaintenanceOut]:
    names = {m.machine_id: m.machine_name for m in db.query(Machine.machine_id, Machine.machine_name).all()}
    users = {u.user_id: (u.full_name or u.username) for u in db.query(User).all()}
    out = []
    for r in rows:
        o = MaintenanceOut.model_validate(r)
        o.machine_name, o.user_name = names.get(r.machine_id), users.get(r.user_id)
        out.append(o)
    return out


def _apply_machine_effects(request: Request, db: Session, log: MaintenanceLog, previous_status: str | None) -> None:
    """Keep the machine record + pipeline consistent with the maintenance lifecycle."""
    machine = db.get(Machine, log.machine_id)
    if machine is None or previous_status == log.status:
        return
    if log.status == "in_progress":
        machine.status = "maintenance"  # readings are ignored while the machine is being worked on
    elif log.status in ("completed", "cancelled") and machine.status == "maintenance":
        machine.status = "active"
    if log.status == "completed":
        log.completed_at = utcnow()
        machine.assigned_engineer_id = None  # maintenance done: release the machine until it's assigned again
        # a repaired machine starts with a clean slate (history windows, smoothing, alert de-duplication)
        pipeline = getattr(request.app.state, "pipeline", None)
        if pipeline:
            pipeline.reset_machine(log.machine_id)
        ingestion = getattr(request.app.state, "ingestion", None)
        if ingestion:
            ingestion.reset_machine(log.machine_id)
        # Demo convenience: tell the SIMULATOR the machine was repaired (a real plant just keeps sending data).
        mq = getattr(request.app.state, "mqtt", None)
        if mq and mq.connected:
            mq.publish_control({"machine_id": log.machine_id, "mode": "normal"})
    from ..services.sensor_cache import sensor_cache
    sensor_cache.invalidate()


@router.post("", response_model=MaintenanceOut, status_code=201)
def create_maintenance(body: MaintenanceCreate, request: Request, db: Session = Depends(get_db),
                       user: User = Depends(get_current_user)):
    machine = db.get(Machine, body.machine_id)
    if not machine:
        raise HTTPException(404, "Machine not found")
    check_machine_access(machine, user)
    prediction_id = body.prediction_id
    alert = None
    if body.alert_id is not None:
        alert = db.get(Alert, body.alert_id)
        if not alert or alert.machine_id != body.machine_id:
            raise HTTPException(400, "alert_id does not belong to this machine")
        prediction_id = prediction_id or alert.prediction_id
    log = MaintenanceLog(machine_id=body.machine_id, user_id=user.user_id, prediction_id=prediction_id,
                         action_type=body.action_type, description=body.description, status=body.status,
                         scheduled_for=_utc(body.scheduled_for))
    db.add(log)
    if alert is not None and not alert.acknowledged:
        alert.acknowledged, alert.acknowledged_by, alert.acknowledged_at = True, user.user_id, utcnow()
    db.flush()
    _apply_machine_effects(request, db, log, previous_status=None if body.status == "scheduled" else "scheduled")
    db.commit()
    if alert is not None:
        from ..services.alerts import alert_to_out
        manager.publish({"type": "alert_update", "alert": alert_to_out(db, alert).model_dump(mode="json")})
    logger.info("Maintenance %s (%s) logged for machine %s by %s", log.log_id, log.action_type, log.machine_id, user.username)
    return to_out(db, [log])[0]


@router.get("/history", response_model=list[MaintenanceOut])
def maintenance_history(machine_id: int | None = None, status: str | None = None,
                        date_from: datetime | None = None, date_to: datetime | None = None,
                        limit: int = Query(200, ge=1, le=2000), offset: int = Query(0, ge=0),
                        db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    q = select(MaintenanceLog)
    if user.role == "engineer":
        # a machine currently assigned to them, OR a record they personally logged (even after it was released)
        assigned = [mid for (mid,) in db.execute(select(Machine.machine_id).where(Machine.assigned_engineer_id == user.user_id)).all()]
        q = q.where(or_(MaintenanceLog.machine_id.in_(assigned), MaintenanceLog.user_id == user.user_id))
    if machine_id is not None:
        q = q.where(MaintenanceLog.machine_id == machine_id)
    if status:
        q = q.where(MaintenanceLog.status == status)
    if date_from:
        q = q.where(MaintenanceLog.created_at >= _utc(date_from))
    if date_to:
        q = q.where(MaintenanceLog.created_at <= _utc(date_to))
    return to_out(db, list(db.scalars(q.order_by(MaintenanceLog.log_id.desc()).offset(offset).limit(limit)).all()))


@router.put("/{log_id}", response_model=MaintenanceOut)
def update_maintenance(log_id: int, body: MaintenanceUpdate, request: Request, db: Session = Depends(get_db),
                       user: User = Depends(get_current_user)):
    log = db.get(MaintenanceLog, log_id)
    if not log:
        raise HTTPException(404, "Maintenance record not found")
    check_machine_access(db.get(Machine, log.machine_id), user)
    prev = log.status
    for k, v in body.model_dump(exclude_unset=True).items():
        if v is not None:
            setattr(log, k, _utc(v) if k == "scheduled_for" else v)
    _apply_machine_effects(request, db, log, previous_status=prev)
    db.commit()
    return to_out(db, [log])[0]
