from __future__ import annotations

import logging

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import SENSOR_DEFAULTS, Machine, Notification, Sensor, User
from ..schemas.machine import MachineAssign, MachineCreate, MachineOut, MachineUpdate, SensorOut
from ..schemas.notification import NotificationOut
from ..services import live_state
from ..services.sensor_cache import sensor_cache
from ..services.summary import enrich_machines
from ..websocket.manager import manager
from .deps import check_machine_access, get_current_user, require_admin

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/machines", tags=["machines"])


def get_machine_or_404(db: Session, machine_id: int) -> Machine:
    m = db.get(Machine, machine_id)
    if not m:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Machine not found")
    return m


@router.get("", response_model=list[MachineOut])
def list_machines(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    q = select(Machine).order_by(Machine.machine_id)
    if user.role == "engineer":
        q = q.where(Machine.assigned_engineer_id == user.user_id)
    machines = db.scalars(q).all()
    return enrich_machines(db, list(machines))


@router.post("", response_model=MachineOut, status_code=201)
def create_machine(body: MachineCreate, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    data = body.model_dump(exclude={"sensor_types"})
    machine = Machine(**data)
    db.add(machine)
    try:
        db.flush()
        for st in dict.fromkeys(body.sensor_types):  # de-dupe, keep order
            d = SENSOR_DEFAULTS[st]
            db.add(Sensor(machine_id=machine.machine_id, sensor_type=st, unit=d["unit"],
                          normal_min=d["normal_min"], normal_max=d["normal_max"]))
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "A machine with this name already exists")
    sensor_cache.invalidate()
    return enrich_machines(db, [machine])[0]


@router.get("/{machine_id}", response_model=MachineOut)
def get_machine(machine_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    machine = get_machine_or_404(db, machine_id)
    check_machine_access(machine, user)
    return enrich_machines(db, [machine])[0]


@router.put("/{machine_id}", response_model=MachineOut)
def update_machine(machine_id: int, body: MachineUpdate, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    machine = get_machine_or_404(db, machine_id)
    for k, v in body.model_dump(exclude_unset=True).items():
        if v is None and k in ("machine_name", "machine_type", "status"):
            continue
        setattr(machine, k, v)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "A machine with this name already exists")
    sensor_cache.invalidate()
    return enrich_machines(db, [machine])[0]


@router.delete("/{machine_id}", status_code=204)
def delete_machine(machine_id: int, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    machine = get_machine_or_404(db, machine_id)
    db.delete(machine)
    db.commit()
    live_state.forget(machine_id)
    sensor_cache.invalidate()
    return None


@router.get("/{machine_id}/sensors", response_model=list[SensorOut])
def machine_sensors(machine_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    machine = get_machine_or_404(db, machine_id)
    check_machine_access(machine, user)
    return db.scalars(select(Sensor).where(Sensor.machine_id == machine_id).order_by(Sensor.sensor_id)).all()


@router.post("/{machine_id}/assign", response_model=MachineOut)
def assign_machine(machine_id: int, body: MachineAssign, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    """Admin-only: assign (or clear) the engineer responsible for this machine's maintenance."""
    machine = get_machine_or_404(db, machine_id)
    engineer = None
    if body.engineer_id is not None:
        engineer = db.get(User, body.engineer_id)
        if not engineer or engineer.role != "engineer" or not engineer.is_active:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "engineer_id must reference an active engineer")
    machine.assigned_engineer_id = body.engineer_id
    db.commit()
    if engineer is not None:
        note = Notification(user_id=engineer.user_id, machine_id=machine.machine_id, type="assignment",
                            message=f"{machine.machine_name} was assigned to you for maintenance.")
        db.add(note)
        db.commit()
        db.refresh(note)
        out = NotificationOut.model_validate(note)
        out.machine_name = machine.machine_name
        manager.publish_to_user(engineer.user_id, {"type": "notification", "notification": out.model_dump(mode="json")})
    return enrich_machines(db, [machine])[0]
