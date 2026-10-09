from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..database import get_db, utcnow
from ..models import Alert, Machine, User
from ..schemas.prediction import AlertOut
from ..services.alerts import alert_to_out
from ..websocket.manager import manager
from .deps import check_machine_access, get_current_user
from .machines import get_machine_or_404
from .predictions import _utc

router = APIRouter(tags=["alerts"])


def _assigned_machine_ids(db: Session, user: User) -> list[int]:
    return [mid for (mid,) in db.execute(select(Machine.machine_id).where(Machine.assigned_engineer_id == user.user_id)).all()]


def query_alerts(db: Session, machine_id: int | None = None, severity: str | None = None,
                 acknowledged: bool | None = None, alert_type: str | None = None,
                 date_from: datetime | None = None, date_to: datetime | None = None,
                 limit: int = 100, offset: int = 0, machine_ids: list[int] | None = None) -> list[Alert]:
    q = select(Alert)
    if machine_id is not None:
        q = q.where(Alert.machine_id == machine_id)
    if machine_ids is not None:
        q = q.where(Alert.machine_id.in_(machine_ids))
    if severity:
        q = q.where(Alert.severity == severity.upper())
    if acknowledged is not None:
        q = q.where(Alert.acknowledged.is_(acknowledged))
    if alert_type:
        q = q.where(Alert.alert_type == alert_type)
    if date_from:
        q = q.where(Alert.created_at >= _utc(date_from))
    if date_to:
        q = q.where(Alert.created_at <= _utc(date_to))
    return list(db.scalars(q.order_by(Alert.alert_id.desc()).offset(offset).limit(limit)).all())


def _out(db: Session, alerts: list[Alert]) -> list[AlertOut]:
    names = {m.machine_id: m.machine_name for m in db.query(Machine.machine_id, Machine.machine_name).all()}
    return [alert_to_out(db, a, names.get(a.machine_id)) for a in alerts]


@router.get("/alerts", response_model=list[AlertOut])
def list_alerts(machine_id: int | None = None, severity: str | None = None, acknowledged: bool | None = None,
                alert_type: str | None = None, date_from: datetime | None = None, date_to: datetime | None = None,
                limit: int = Query(100, ge=1, le=1000), offset: int = Query(0, ge=0),
                db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    machine_ids = None
    if user.role == "engineer":
        machine_ids = _assigned_machine_ids(db, user)
        if machine_id is not None and machine_id not in machine_ids:
            return []
    return _out(db, query_alerts(db, machine_id, severity, acknowledged, alert_type, date_from, date_to, limit, offset, machine_ids))


@router.get("/machines/{machine_id}/alerts", response_model=list[AlertOut])
def machine_alerts(machine_id: int, acknowledged: bool | None = None, limit: int = Query(100, ge=1, le=1000),
                   db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    machine = get_machine_or_404(db, machine_id)
    check_machine_access(machine, user)
    return _out(db, query_alerts(db, machine_id=machine_id, acknowledged=acknowledged, limit=limit))


@router.get("/alerts/{alert_id}", response_model=AlertOut)
def get_alert(alert_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    a = db.get(Alert, alert_id)
    if not a:
        raise HTTPException(404, "Alert not found")
    check_machine_access(get_machine_or_404(db, a.machine_id), user)
    return _out(db, [a])[0]


@router.post("/alerts/{alert_id}/acknowledge", response_model=AlertOut)
def acknowledge_alert(alert_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    a = db.get(Alert, alert_id)
    if not a:
        raise HTTPException(404, "Alert not found")
    check_machine_access(get_machine_or_404(db, a.machine_id), user)
    if not a.acknowledged:
        a.acknowledged, a.acknowledged_by, a.acknowledged_at = True, user.user_id, utcnow()
        db.commit()
    out = _out(db, [a])[0]
    manager.publish({"type": "alert_update", "alert": out.model_dump(mode="json")})
    return out
