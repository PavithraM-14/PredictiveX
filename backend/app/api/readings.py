"""Sensor reading endpoints: device ingestion over REST + history for charts."""
from __future__ import annotations

import hmac
import logging
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import get_settings
from ..database import get_db
from ..models import Machine, Sensor, SensorReading, User
from ..schemas.reading import IngestResult, ReadingIn
from ..services import live_state
from .deps import get_current_user

logger = logging.getLogger(__name__)
router = APIRouter(tags=["readings"])


@router.post("/ingest/readings", response_model=IngestResult, summary="REST ingestion for IoT devices (alternative to MQTT)")
async def ingest_readings(request: Request, readings: list[ReadingIn], x_api_key: str = Header(default="")):
    """Same pipeline as MQTT. Authenticated with the device key (`X-API-Key`, env INGEST_API_KEY)."""
    key = get_settings().ingest_api_key
    if not key:
        raise HTTPException(503, "REST ingestion is disabled (INGEST_API_KEY not configured)")
    if not hmac.compare_digest(x_api_key.encode(), key.encode()):
        raise HTTPException(401, "Invalid API key")
    if len(readings) > 1000:
        raise HTTPException(413, "At most 1000 readings per request")
    svc = request.app.state.ingestion
    accepted = sum(1 for r in readings if svc.submit(r))
    return IngestResult(accepted=accepted, rejected=len(readings) - accepted)


def _downsample(points: list[tuple[datetime, float]], max_points: int) -> list[tuple[datetime, float]]:
    if len(points) <= max_points:
        return points
    step = len(points) / max_points
    out = []
    for i in range(max_points):
        chunk = points[int(i * step): int((i + 1) * step)] or [points[-1]]
        out.append((chunk[-1][0], sum(v for _, v in chunk) / len(chunk)))
    return out


@router.get("/machines/{machine_id}/readings")
def machine_readings(
    machine_id: int,
    minutes: int = Query(30, ge=1, le=60 * 24 * 14),
    max_points: int = Query(300, ge=10, le=2000),
    sensor_type: str | None = None,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    if not db.get(Machine, machine_id):
        raise HTTPException(404, "Machine not found")
    q = select(Sensor).where(Sensor.machine_id == machine_id).order_by(Sensor.sensor_id)
    if sensor_type:
        q = q.where(Sensor.sensor_type == sensor_type)
    sensors = db.scalars(q).all()
    since = datetime.now(timezone.utc) - timedelta(minutes=minutes)
    out = {}
    for s in sensors:
        rows = db.execute(
            select(SensorReading.timestamp, SensorReading.value)
            .where(SensorReading.sensor_id == s.sensor_id, SensorReading.timestamp >= since)
            .order_by(SensorReading.timestamp)
        ).all()
        pts = _downsample([(t, v) for t, v in rows], max_points)
        out[s.sensor_type] = {
            "sensor_id": s.sensor_id, "unit": s.unit, "normal_min": s.normal_min, "normal_max": s.normal_max,
            "count": len(rows), "points": [[t.isoformat(), round(v, 4)] for t, v in pts],
        }
    return {"machine_id": machine_id, "since": since.isoformat(), "sensors": out}


@router.get("/machines/{machine_id}/latest")
def machine_latest(machine_id: int, db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    """Most recent value of every sensor of the machine."""
    if not db.get(Machine, machine_id):
        raise HTTPException(404, "Machine not found")
    sensors = db.scalars(select(Sensor).where(Sensor.machine_id == machine_id).order_by(Sensor.sensor_id)).all()
    values = []
    for s in sensors:
        row = db.execute(
            select(SensorReading.timestamp, SensorReading.value)
            .where(SensorReading.sensor_id == s.sensor_id)
            .order_by(SensorReading.timestamp.desc()).limit(1)
        ).first()
        values.append({
            "sensor_type": s.sensor_type, "unit": s.unit, "normal_min": s.normal_min, "normal_max": s.normal_max,
            "value": row[1] if row else None, "timestamp": row[0].isoformat() if row else None,
        })
    return {"machine_id": machine_id, "online": live_state.is_online(machine_id), "sensors": values}
