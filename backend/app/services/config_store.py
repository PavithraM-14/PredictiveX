"""Runtime configuration persisted in the `app_settings` table, cached in memory."""
from __future__ import annotations

import threading
import time

from .. import database
from ..models import AppSetting
from ..schemas.config import RuntimeConfig

KEY = "runtime_config"
_lock = threading.Lock()
_cache: tuple[float, RuntimeConfig] | None = None
TTL = 10.0


def get_config() -> RuntimeConfig:
    global _cache
    with _lock:
        if _cache and time.monotonic() - _cache[0] < TTL:
            return _cache[1]
        with database.SessionLocal() as db:
            row = db.get(AppSetting, KEY)
            try:
                cfg = RuntimeConfig.model_validate(row.value) if row else RuntimeConfig()
            except ValueError:
                cfg = RuntimeConfig()
        _cache = (time.monotonic(), cfg)
        return cfg


def save_config(cfg: RuntimeConfig, user_id: int | None) -> RuntimeConfig:
    global _cache
    with database.SessionLocal() as db:
        row = db.get(AppSetting, KEY)
        data = cfg.model_dump()
        if row:
            row.value, row.updated_by = data, user_id
        else:
            db.add(AppSetting(key=KEY, value=data, updated_by=user_id))
        db.commit()
    with _lock:
        _cache = (time.monotonic(), cfg)
    return cfg


def reset_cache() -> None:
    global _cache
    with _lock:
        _cache = None
