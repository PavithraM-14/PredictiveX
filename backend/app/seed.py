"""Idempotent first-run data: bootstrap administrator and (optionally) demo machines.

Credentials come from the environment (BOOTSTRAP_ADMIN_*) - none are hardcoded.
Machines are ordinary database rows; the frontend never hardcodes them.
"""
from __future__ import annotations

import logging
from datetime import date

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .config import get_settings
from .models import SENSOR_DEFAULTS, Machine, Sensor, User
from .security import hash_password

logger = logging.getLogger(__name__)

ALL_SENSORS = ["temperature", "vibration", "pressure", "current", "speed", "load"]

DEMO_MACHINES = [
    # name, type, location, installed, sensors
    ("Pump #01", "Centrifugal Pump", "Plant A - Line 1", date(2022, 3, 14), ALL_SENSORS),
    ("Pump #02", "Centrifugal Pump", "Plant A - Line 2", date(2022, 9, 2), ALL_SENSORS),
    ("Motor #01", "Induction Motor", "Plant B - Hall 3", date(2021, 6, 21), ["temperature", "vibration", "current", "speed", "load"]),
    ("Compressor #01", "Screw Compressor", "Plant B - Utilities", date(2023, 1, 9), ALL_SENSORS),
]


def bootstrap_admin(db: Session) -> None:
    s = get_settings()
    if not (s.bootstrap_admin_username and s.bootstrap_admin_password and s.bootstrap_admin_email):
        return
    if db.scalar(select(User).where(User.username == s.bootstrap_admin_username)):
        return
    if len(s.bootstrap_admin_password) < 8:
        logger.error("BOOTSTRAP_ADMIN_PASSWORD must be at least 8 characters - admin not created")
        return
    db.add(User(
        username=s.bootstrap_admin_username, email=s.bootstrap_admin_email, full_name="System Administrator",
        hashed_password=hash_password(s.bootstrap_admin_password), role="admin",
    ))
    db.commit()
    logger.info("Bootstrap administrator '%s' created", s.bootstrap_admin_username)


def seed_demo_machines(db: Session) -> None:
    if not get_settings().seed_demo_machines:
        return
    if (db.scalar(select(func.count()).select_from(Machine)) or 0) > 0:
        return
    for name, mtype, loc, installed, sensors in DEMO_MACHINES:
        m = Machine(machine_name=name, machine_type=mtype, location=loc, installation_date=installed, status="active")
        db.add(m)
        db.flush()
        for st in sensors:
            d = SENSOR_DEFAULTS[st]
            db.add(Sensor(machine_id=m.machine_id, sensor_type=st, unit=d["unit"],
                          normal_min=d["normal_min"], normal_max=d["normal_max"]))
    db.commit()
    logger.info("Seeded %d demo machines", len(DEMO_MACHINES))
