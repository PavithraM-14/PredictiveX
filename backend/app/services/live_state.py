"""Tiny process-wide registry of "when did we last hear from this machine".

The ingestion pipeline calls `touch()`; the API uses it to compute Online/Offline without
hitting the database on every dashboard refresh.
"""
from __future__ import annotations

import threading
from datetime import datetime, timezone

from ..config import get_settings

_lock = threading.Lock()
_last_seen: dict[int, datetime] = {}


def touch(machine_id: int, ts: datetime | None = None) -> None:
    with _lock:
        _last_seen[machine_id] = ts or datetime.now(timezone.utc)


def last_seen(machine_id: int) -> datetime | None:
    with _lock:
        return _last_seen.get(machine_id)


def is_online(machine_id: int, now: datetime | None = None) -> bool:
    ts = last_seen(machine_id)
    if ts is None:
        return False
    now = now or datetime.now(timezone.utc)
    return (now - ts).total_seconds() <= get_settings().machine_offline_seconds


def forget(machine_id: int) -> None:
    with _lock:
        _last_seen.pop(machine_id, None)


def reset() -> None:
    with _lock:
        _last_seen.clear()
