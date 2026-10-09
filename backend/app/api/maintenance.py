"""Work orders (stored in maintenance_logs).

The administrator creates a work order for a machine and assigns an engineer; the engineer sees it, starts it and completes it
(with notes). An engineer can only see/act on work orders assigned to them, and only for the machines those work orders are on.
"""
from __future__ import annotations

import logging
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..database import get_db, utcnow
from ..models import Alert, Machine, MaintenanceLog, Notification, User
from ..schemas.maintenance import MaintenanceCreate, MaintenanceOut, MaintenanceUpdate
from ..schemas.notification import NotificationOut
from ..websocket.manager import manager
from .deps import ACTIVE_WORK_ORDER, get_current_user, require_admin
from .predictions import _utc

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/maintenance", tags=["maintenance"])

# what an engineer may do to a work order assigned to them
ENGINEER_TRANSITIONS = {"scheduled": {"in_progress"}, "in_progress": {"completed"}}


def to_out(db: Session, rows: list[MaintenanceLog]) -> list[MaintenanceOut]:
    machines = {m.machine_id: m for m in db.query(Machine).all()}
    users = {u.user_id: (u.full_name or u.username) for u in db.query(User).all()}
    out = []
    for r in rows:
        o = MaintenanceOut.model_validate(r)
        m = machines.get(r.machine_id)
        o.machine_name, o.machine_type = (m.machine_name, m.machine_type) if m else (None, None)
        o.user_name, o.assigned_to_name = users.get(r.user_id), users.get(r.assigned_to_id)
        out.append(o)
    return out


def _engineer_or_400(db: Session, engineer_id: int) -> User:
    eng = db.get(User, engineer_id)
    if not eng or eng.role != "engineer" or not eng.is_active:
        raise HTTPException(400, "assigned_to_id must reference an active engineer")
    return eng


def _notify_assignment(db: Session, log: MaintenanceLog, machine: Machine, reassigned: bool = False) -> None:
    due = f", due {log.scheduled_for:%d %b %H:%M}" if log.scheduled_for else ""
    verb = "reassigned to you" if reassigned else "assigned to you"
    note = Notification(user_id=log.assigned_to_id, machine_id=machine.machine_id, type="work_order",
                        message=f"Work order #{log.log_id} {verb}: {log.action_type} on {machine.machine_name} ({log.priority}{due})")
    db.add(note)
    db.commit()
    db.refresh(note)
    out = NotificationOut.model_validate(note)
    out.machine_name = machine.machine_name
    manager.publish_to_user(log.assigned_to_id, {"type": "notification", "notification": out.model_dump(mode="json")})


def _apply_machine_effects(request: Request, db: Session, log: MaintenanceLog, previous_status: str | None) -> None:
    """Keep the machine record + pipeline consistent with the work-order lifecycle."""
    machine = db.get(Machine, log.machine_id)
    if machine is None or previous_status == log.status:
        return
    if log.status == "in_progress":
        log.started_at = log.started_at or utcnow()
        machine.status = "maintenance"  # readings are ignored while the machine is being worked on
    elif log.status in ("completed", "cancelled") and machine.status == "maintenance":
        still_open = db.scalar(select(MaintenanceLog.log_id).where(
            MaintenanceLog.machine_id == machine.machine_id, MaintenanceLog.status == "in_progress",
            MaintenanceLog.log_id != log.log_id).limit(1))
        if still_open is None:
            machine.status = "active"
    if log.status == "completed":
        log.completed_at = utcnow()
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
def create_work_order(body: MaintenanceCreate, request: Request, db: Session = Depends(get_db),
                      user: User = Depends(require_admin)):
    machine = db.get(Machine, body.machine_id)
    if not machine:
        raise HTTPException(404, "Machine not found")
    if body.assigned_to_id is not None:
        _engineer_or_400(db, body.assigned_to_id)
    prediction_id = body.prediction_id
    alert = None
    if body.alert_id is not None:
        alert = db.get(Alert, body.alert_id)
        if not alert or alert.machine_id != body.machine_id:
            raise HTTPException(400, "alert_id does not belong to this machine")
        prediction_id = prediction_id or alert.prediction_id
    log = MaintenanceLog(machine_id=body.machine_id, user_id=user.user_id, assigned_to_id=body.assigned_to_id,
                         prediction_id=prediction_id, action_type=body.action_type, description=body.description,
                         status=body.status, priority=body.priority, scheduled_for=_utc(body.scheduled_for))
    db.add(log)
    if alert is not None and not alert.acknowledged:
        alert.acknowledged, alert.acknowledged_by, alert.acknowledged_at = True, user.user_id, utcnow()
    db.flush()
    _apply_machine_effects(request, db, log, previous_status=None if body.status == "scheduled" else "scheduled")
    db.commit()
    if alert is not None:
        from ..services.alerts import alert_to_out
        manager.publish({"type": "alert_update", "alert": alert_to_out(db, alert).model_dump(mode="json")})
    if log.assigned_to_id and log.status in ACTIVE_WORK_ORDER:
        _notify_assignment(db, log, machine)
    logger.info("Work order %s (%s, %s) on machine %s created by %s, assigned to %s", log.log_id, log.action_type, log.priority,
                log.machine_id, user.username, log.assigned_to_id)
    return to_out(db, [log])[0]


@router.get("/history", response_model=list[MaintenanceOut])
def list_work_orders(machine_id: int | None = None, status: str | None = None, priority: str | None = None,
                     assigned_to_id: int | None = None, date_from: datetime | None = None, date_to: datetime | None = None,
                     limit: int = Query(200, ge=1, le=2000), offset: int = Query(0, ge=0),
                     db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    q = select(MaintenanceLog)
    if user.role == "engineer":
        q = q.where(MaintenanceLog.assigned_to_id == user.user_id)  # engineers only ever see their own work orders
    elif assigned_to_id is not None:
        q = q.where(MaintenanceLog.assigned_to_id == assigned_to_id)
    if machine_id is not None:
        q = q.where(MaintenanceLog.machine_id == machine_id)
    if status:
        q = q.where(MaintenanceLog.status == status)
    if priority:
        q = q.where(MaintenanceLog.priority == priority.upper())
    if date_from:
        q = q.where(MaintenanceLog.created_at >= _utc(date_from))
    if date_to:
        q = q.where(MaintenanceLog.created_at <= _utc(date_to))
    return to_out(db, list(db.scalars(q.order_by(MaintenanceLog.log_id.desc()).offset(offset).limit(limit)).all()))


@router.put("/{log_id}", response_model=MaintenanceOut)
def update_work_order(log_id: int, body: MaintenanceUpdate, request: Request, db: Session = Depends(get_db),
                      user: User = Depends(get_current_user)):
    log = db.get(MaintenanceLog, log_id)
    if not log:
        raise HTTPException(404, "Work order not found")
    data = body.model_dump(exclude_unset=True)
    prev, prev_assignee = log.status, log.assigned_to_id

    if user.role == "engineer":
        if log.assigned_to_id != user.user_id:
            raise HTTPException(403, "This work order is not assigned to you")
        if set(data) - {"status", "completion_notes"}:
            raise HTTPException(403, "Engineers can only start or complete their work orders and add notes")
        new_status = data.get("status")
        if new_status is not None and new_status != log.status and new_status not in ENGINEER_TRANSITIONS.get(log.status, set()):
            raise HTTPException(409, f"A work order that is '{log.status}' cannot move to '{new_status}'")
        if log.status in ("completed", "cancelled"):
            raise HTTPException(409, f"This work order is already {log.status}")
    elif "assigned_to_id" in data and data["assigned_to_id"] is not None:
        _engineer_or_400(db, data["assigned_to_id"])

    for k, v in data.items():
        if k == "assigned_to_id":
            log.assigned_to_id = v  # None = unassign
        elif v is not None:
            setattr(log, k, _utc(v) if k == "scheduled_for" else v)
    _apply_machine_effects(request, db, log, previous_status=prev)
    db.commit()
    if user.role != "engineer" and log.assigned_to_id and log.assigned_to_id != prev_assignee and log.status in ACTIVE_WORK_ORDER:
        _notify_assignment(db, log, db.get(Machine, log.machine_id), reassigned=prev_assignee is not None)
    return to_out(db, [log])[0]
