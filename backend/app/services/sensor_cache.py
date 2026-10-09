"""In-memory (machine_id, sensor_type) -> Sensor lookup used by the hot ingestion path.

Ingestion handles many messages per second; hitting the DB for the sensor row each time
would be wasteful. CRUD endpoints call `invalidate()` after any change.
"""
from __future__ import annotations

import threading
import time
from dataclasses import dataclass

from sqlalchemy import select

from .. import database
from ..models import Machine, Sensor


@dataclass(frozen=True)
class SensorInfo:
    sensor_id: int
    machine_id: int
    sensor_type: str
    unit: str
    normal_min: float
    normal_max: float
    active: bool
    machine_active: bool


class SensorCache:
    TTL = 60.0

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._by_key: dict[tuple[int, str], SensorInfo] = {}
        self._loaded_at = 0.0
        self._dirty = True
        self.version = 0  # bumped on every invalidate so dependants can refresh derived state

    def invalidate(self) -> None:
        with self._lock:
            self._dirty = True
            self.version += 1

    def _reload(self) -> None:
        with database.SessionLocal() as db:
            rows = db.execute(
                select(Sensor, Machine.status).join(Machine, Machine.machine_id == Sensor.machine_id)
            ).all()
        self._by_key = {
            (s.machine_id, s.sensor_type): SensorInfo(
                s.sensor_id, s.machine_id, s.sensor_type, s.unit, s.normal_min, s.normal_max,
                s.status == "active", mstatus == "active",
            )
            for s, mstatus in rows
        }
        self._loaded_at = time.monotonic()
        self._dirty = False

    def get(self, machine_id: int, sensor_type: str) -> SensorInfo | None:
        with self._lock:
            if self._dirty or time.monotonic() - self._loaded_at > self.TTL:
                self._reload()
            return self._by_key.get((machine_id, sensor_type))

    def for_machine(self, machine_id: int) -> list[SensorInfo]:
        with self._lock:
            if self._dirty or time.monotonic() - self._loaded_at > self.TTL:
                self._reload()
            return [v for (mid, _), v in self._by_key.items() if mid == machine_id]


sensor_cache = SensorCache()
