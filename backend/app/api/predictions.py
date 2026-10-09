from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from ..config import get_settings
from ..database import get_db
from ..models import Alert, Machine, Prediction, User
from ..schemas.prediction import AlertOut, PredictionOut
from ..services.alerts import alert_to_out
from ml.config import RUL_CAP_FRAMES
from .deps import check_machine_access, get_current_user
from .machines import get_machine_or_404

router = APIRouter(tags=["predictions"])


def _utc(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt.astimezone(timezone.utc)


def latest_prediction(db: Session, machine_id: int) -> Prediction | None:
    return db.scalars(
        select(Prediction).options(selectinload(Prediction.factors))
        .where(Prediction.machine_id == machine_id).order_by(Prediction.prediction_id.desc()).limit(1)
    ).first()


@router.get("/machines/{machine_id}/prediction", response_model=PredictionOut)
def machine_prediction(machine_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    check_machine_access(get_machine_or_404(db, machine_id), user)
    p = latest_prediction(db, machine_id)
    if not p:
        raise HTTPException(404, "No prediction yet for this machine (waiting for sensor data / models)")
    return p


@router.get("/machines/{machine_id}/rul")
def machine_rul(machine_id: int, history: int = Query(60, ge=1, le=500),
                db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    check_machine_access(get_machine_or_404(db, machine_id), user)
    rows = db.scalars(select(Prediction).where(Prediction.machine_id == machine_id, Prediction.rul_hours.is_not(None))
                      .order_by(Prediction.prediction_id.desc()).limit(history)).all()
    if not rows:
        raise HTTPException(404, "No RUL prediction yet for this machine")
    cur = rows[0]
    band = (cur.snapshot or {}).get("rul_band_hours") or [None, None]
    hpf = get_settings().hours_per_frame
    return {
        "machine_id": machine_id, "timestamp": cur.timestamp, "rul_hours": cur.rul_hours,
        "rul_low_hours": band[0], "rul_high_hours": band[1], "confidence": cur.rul_confidence, "at_cap": cur.rul_at_cap,
        "horizon_hours": RUL_CAP_FRAMES * hpf, "model": (cur.snapshot or {}).get("rul_model"),
        "history": [{"timestamp": r.timestamp, "rul_hours": r.rul_hours, "risk_level": r.risk_level} for r in reversed(rows)],
    }


@router.get("/machines/{machine_id}/explanation")
def machine_explanation(machine_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    """Explanation of the machine's current state: risk, RUL, SHAP contributing factors, recommendation."""
    machine = get_machine_or_404(db, machine_id)
    check_machine_access(machine, user)
    p = latest_prediction(db, machine_id)
    if not p:
        raise HTTPException(404, "No prediction yet for this machine")
    alert = db.scalars(select(Alert).where(Alert.machine_id == machine_id, Alert.acknowledged.is_(False))
                       .order_by(Alert.alert_id.desc()).limit(1)).first()
    return {
        "machine": {"machine_id": machine.machine_id, "machine_name": machine.machine_name, "machine_type": machine.machine_type},
        "prediction": PredictionOut.model_validate(p),
        "alert": alert_to_out(db, alert, machine.machine_name) if alert else None,
    }


@router.get("/alerts/{alert_id}/explanation")
def alert_explanation(alert_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    alert = db.get(Alert, alert_id)
    if not alert:
        raise HTTPException(404, "Alert not found")
    machine = db.get(Machine, alert.machine_id)
    check_machine_access(machine, user)
    pred = None
    if alert.prediction_id:
        pred = db.scalars(select(Prediction).options(selectinload(Prediction.factors))
                          .where(Prediction.prediction_id == alert.prediction_id)).first()
    return {
        "machine": {"machine_id": machine.machine_id, "machine_name": machine.machine_name, "machine_type": machine.machine_type},
        "prediction": PredictionOut.model_validate(pred) if pred else None,
        "alert": alert_to_out(db, alert, machine.machine_name),
    }


@router.get("/machines/{machine_id}/predictions", response_model=list[PredictionOut])
def machine_predictions(machine_id: int, limit: int = Query(100, ge=1, le=1000), db: Session = Depends(get_db),
                        user: User = Depends(get_current_user)):
    check_machine_access(get_machine_or_404(db, machine_id), user)
    return db.scalars(select(Prediction).options(selectinload(Prediction.factors))
                      .where(Prediction.machine_id == machine_id).order_by(Prediction.prediction_id.desc()).limit(limit)).all()


@router.get("/predictions", response_model=list[PredictionOut])
def list_predictions(machine_id: int | None = None, risk_level: str | None = None, only_anomalies: bool = False,
                     date_from: datetime | None = None, date_to: datetime | None = None,
                     limit: int = Query(100, ge=1, le=1000), offset: int = Query(0, ge=0),
                     db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    q = select(Prediction).options(selectinload(Prediction.factors))
    if user.role == "engineer":
        assigned = [mid for (mid,) in db.execute(select(Machine.machine_id).where(Machine.assigned_engineer_id == user.user_id)).all()]
        if machine_id is not None and machine_id not in assigned:
            return []
        q = q.where(Prediction.machine_id.in_(assigned))
    if machine_id is not None:
        q = q.where(Prediction.machine_id == machine_id)
    if risk_level:
        q = q.where(Prediction.risk_level == risk_level.upper())
    if only_anomalies:
        q = q.where(Prediction.is_anomaly.is_(True))
    if date_from:
        q = q.where(Prediction.timestamp >= _utc(date_from))
    if date_to:
        q = q.where(Prediction.timestamp <= _utc(date_to))
    return db.scalars(q.order_by(Prediction.prediction_id.desc()).offset(offset).limit(limit)).all()
