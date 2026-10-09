"""Reports built from stored data only (predictions, alerts, maintenance) + CSV export."""
from __future__ import annotations

import csv
import io
from collections import defaultdict
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Alert, Machine, MaintenanceLog, Prediction, User
from .deps import get_current_user
from .predictions import _utc

router = APIRouter(prefix="/reports", tags=["reports"])
RISK_TO_ALERT = {"MEDIUM": "MEDIUM", "HIGH": "HIGH", "CRITICAL": "CRITICAL"}
RISK_ORDER = {"LOW": 0, "MEDIUM": 1, "HIGH": 2, "CRITICAL": 3}


def _range(date_from, date_to):
    end = _utc(date_to) or datetime.now(timezone.utc)
    start = _utc(date_from) or end - timedelta(days=7)
    return start, end


def _load(db: Session, machine_id, start, end, risk_level, alert_type):
    pq = select(Prediction).where(Prediction.timestamp >= start, Prediction.timestamp <= end)
    aq = select(Alert).where(Alert.created_at >= start, Alert.created_at <= end)
    mq = select(MaintenanceLog).where(MaintenanceLog.created_at >= start, MaintenanceLog.created_at <= end)
    if machine_id is not None:
        pq, aq, mq = (q.where(getattr(m, "machine_id") == machine_id) for q, m in ((pq, Prediction), (aq, Alert), (mq, MaintenanceLog)))
    if risk_level:
        rl = risk_level.upper()
        pq = pq.where(Prediction.risk_level == rl)
        aq = aq.where(Alert.severity == RISK_TO_ALERT.get(rl, "__none__"))
    if alert_type:
        aq = aq.where(Alert.alert_type == alert_type)
    return (db.scalars(pq.order_by(Prediction.timestamp)).all(), db.scalars(aq.order_by(Alert.created_at)).all(),
            db.scalars(mq.order_by(MaintenanceLog.created_at)).all())


def _trend(preds: list[Prediction], start: datetime, end: datetime) -> dict:
    bucket = timedelta(hours=1) if (end - start) <= timedelta(days=3) else timedelta(days=1)
    per: dict[int, dict[datetime, list[Prediction]]] = defaultdict(lambda: defaultdict(list))
    for p in preds:
        ts = p.timestamp
        key = datetime.fromtimestamp((ts.timestamp() // bucket.total_seconds()) * bucket.total_seconds(), tz=timezone.utc)
        per[p.machine_id][key].append(p)
    series = {}
    for mid, buckets in per.items():
        series[mid] = [{
            "bucket": k.isoformat(),
            "avg_risk_score": sum(p.risk_score for p in v) / len(v),
            "max_risk_level": max((p.risk_level for p in v), key=lambda x: RISK_ORDER.get(x, 0)),
            "avg_rul_hours": (sum(p.rul_hours for p in v if p.rul_hours is not None) / max(1, sum(1 for p in v if p.rul_hours is not None)))
            if any(p.rul_hours is not None for p in v) else None,
            "anomalies": sum(1 for p in v if p.is_anomaly), "samples": len(v),
        } for k, v in sorted(buckets.items())]
    return {"bucket_hours": bucket.total_seconds() / 3600, "series": series}


@router.get("")
def report(machine_id: int | None = None, date_from: datetime | None = None, date_to: datetime | None = None,
           risk_level: str | None = None, alert_type: str | None = None,
           db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    start, end = _range(date_from, date_to)
    preds, alerts, maint = _load(db, machine_id, start, end, risk_level, alert_type)
    names = {m.machine_id: m.machine_name for m in db.query(Machine.machine_id, Machine.machine_name).all()}
    rul = [p.rul_hours for p in preds if p.rul_hours is not None]
    rul_unc = [p.rul_hours for p in preds if p.rul_hours is not None and not p.rul_at_cap]

    def count_by(rows, attr):
        d: dict[str, int] = defaultdict(int)
        for r in rows:
            d[getattr(r, attr)] += 1
        return dict(d)

    trend = _trend(preds, start, end)
    trend["machine_names"] = {str(k): names.get(k, str(k)) for k in trend["series"]}
    return {
        "range": {"from": start, "to": end},
        "filters": {"machine_id": machine_id, "risk_level": risk_level, "alert_type": alert_type},
        "summary": {
            "evaluations": len(preds),
            "anomalies": sum(1 for p in preds if p.is_anomaly),
            "alerts": len(alerts),
            "alerts_acknowledged": sum(1 for a in alerts if a.acknowledged),
            "average_rul_hours": sum(rul) / len(rul) if rul else None,
            "average_rul_uncapped_hours": sum(rul_unc) / len(rul_unc) if rul_unc else None,
            "maintenance_actions": len(maint),
            "maintenance_completed": sum(1 for m in maint if m.status == "completed"),
            "alerts_by_severity": count_by(alerts, "severity"), "alerts_by_type": count_by(alerts, "alert_type"),
            "evaluations_by_risk_level": count_by(preds, "risk_level"), "maintenance_by_status": count_by(maint, "status"),
        },
        "trend": trend,
        "alerts": [{"alert_id": a.alert_id, "machine": names.get(a.machine_id), "type": a.alert_type, "severity": a.severity,
                    "message": a.message, "created_at": a.created_at, "acknowledged": a.acknowledged} for a in alerts[-200:]][::-1],
        "maintenance": [{"log_id": m.log_id, "machine": names.get(m.machine_id), "action_type": m.action_type, "status": m.status,
                         "description": m.description, "created_at": m.created_at, "completed_at": m.completed_at} for m in maint[-200:]][::-1],
    }


def _csv(rows: list[dict], filename: str) -> StreamingResponse:
    buf = io.StringIO()
    if rows:
        w = csv.DictWriter(buf, fieldnames=list(rows[0].keys()))
        w.writeheader()
        for r in rows:
            w.writerow({k: (v.isoformat() if isinstance(v, datetime) else v) for k, v in r.items()})
    buf.seek(0)
    return StreamingResponse(iter([buf.getvalue()]), media_type="text/csv",
                             headers={"Content-Disposition": f'attachment; filename="{filename}"'})


@router.get("/export")
def export_csv(kind: str = Query("alerts", pattern="^(alerts|predictions|maintenance)$"),
               machine_id: int | None = None, date_from: datetime | None = None, date_to: datetime | None = None,
               risk_level: str | None = None, alert_type: str | None = None,
               db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    start, end = _range(date_from, date_to)
    preds, alerts, maint = _load(db, machine_id, start, end, risk_level, alert_type)
    names = {m.machine_id: m.machine_name for m in db.query(Machine.machine_id, Machine.machine_name).all()}
    if kind == "alerts":
        rows = [{"alert_id": a.alert_id, "machine": names.get(a.machine_id), "alert_type": a.alert_type, "sensor": a.sensor_type,
                 "severity": a.severity, "message": a.message, "recommendation": a.recommendation, "created_at": a.created_at,
                 "acknowledged": a.acknowledged, "acknowledged_at": a.acknowledged_at} for a in alerts]
    elif kind == "predictions":
        rows = [{"prediction_id": p.prediction_id, "machine": names.get(p.machine_id), "timestamp": p.timestamp,
                 "anomaly_score": round(p.anomaly_score, 4), "is_anomaly": p.is_anomaly, "anomaly_severity": p.anomaly_severity,
                 "rul_hours": None if p.rul_hours is None else round(p.rul_hours, 2), "rul_at_cap": p.rul_at_cap,
                 "risk_score": round(p.risk_score, 4), "risk_level": p.risk_level, "recommended_action": p.recommended_action}
                for p in preds]
    else:
        rows = [{"log_id": m.log_id, "machine": names.get(m.machine_id), "action_type": m.action_type, "status": m.status,
                 "description": m.description, "scheduled_for": m.scheduled_for, "completed_at": m.completed_at,
                 "created_at": m.created_at} for m in maint]
    if not rows:
        rows = [{"info": "no data for the selected filters"}]
    return _csv(rows, f"predictivex_{kind}_{start:%Y%m%d}_{end:%Y%m%d}.csv")
