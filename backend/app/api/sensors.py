from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import SENSOR_DEFAULTS, Machine, Sensor, User
from ..schemas.machine import SensorCreate, SensorOut, SensorUpdate
from ..services.sensor_cache import sensor_cache
from .deps import get_current_user, require_admin

router = APIRouter(prefix="/sensors", tags=["sensors"])


def _check_range(lo: float, hi: float) -> None:
    if lo >= hi:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "normal_min must be lower than normal_max")


@router.get("", response_model=list[SensorOut])
def list_sensors(machine_id: int | None = None, db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    q = select(Sensor).order_by(Sensor.machine_id, Sensor.sensor_id)
    if machine_id is not None:
        q = q.where(Sensor.machine_id == machine_id)
    return db.scalars(q).all()


@router.post("", response_model=SensorOut, status_code=201)
def create_sensor(body: SensorCreate, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    if not db.get(Machine, body.machine_id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Machine not found")
    d = SENSOR_DEFAULTS[body.sensor_type]
    lo = body.normal_min if body.normal_min is not None else d["normal_min"]
    hi = body.normal_max if body.normal_max is not None else d["normal_max"]
    _check_range(lo, hi)
    sensor = Sensor(machine_id=body.machine_id, sensor_type=body.sensor_type, unit=body.unit or d["unit"],
                    normal_min=lo, normal_max=hi, status=body.status)
    db.add(sensor)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "This machine already has a sensor of that type")
    sensor_cache.invalidate()
    return sensor


@router.get("/{sensor_id}", response_model=SensorOut)
def get_sensor(sensor_id: int, db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    s = db.get(Sensor, sensor_id)
    if not s:
        raise HTTPException(404, "Sensor not found")
    return s


@router.put("/{sensor_id}", response_model=SensorOut)
def update_sensor(sensor_id: int, body: SensorUpdate, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    s = db.get(Sensor, sensor_id)
    if not s:
        raise HTTPException(404, "Sensor not found")
    data = {k: v for k, v in body.model_dump(exclude_unset=True).items() if v is not None}
    _check_range(data.get("normal_min", s.normal_min), data.get("normal_max", s.normal_max))
    for k, v in data.items():
        setattr(s, k, v)
    db.commit()
    sensor_cache.invalidate()
    return s


@router.delete("/{sensor_id}", status_code=204)
def delete_sensor(sensor_id: int, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    s = db.get(Sensor, sensor_id)
    if not s:
        raise HTTPException(404, "Sensor not found")
    db.delete(s)
    db.commit()
    sensor_cache.invalidate()
    return None
