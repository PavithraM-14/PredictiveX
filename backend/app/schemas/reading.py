from __future__ import annotations

import math
from datetime import datetime, timedelta, timezone
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

SensorTypeT = Literal["temperature", "vibration", "pressure", "current", "speed", "load"]


class ReadingIn(BaseModel):
    """Wire format for one sensor reading (MQTT payload and REST ingestion)."""

    machine_id: int = Field(gt=0)
    sensor_type: SensorTypeT
    value: float
    timestamp: datetime

    @field_validator("value")
    @classmethod
    def _finite(cls, v: float) -> float:
        if not math.isfinite(v) or abs(v) > 1e9:
            raise ValueError("value must be a finite number")
        return v

    @field_validator("timestamp")
    @classmethod
    def _tz(cls, v: datetime) -> datetime:
        if v.tzinfo is None:  # naive -> assume UTC
            v = v.replace(tzinfo=timezone.utc)
        v = v.astimezone(timezone.utc)
        if v > datetime.now(timezone.utc) + timedelta(minutes=5):
            raise ValueError("timestamp is in the future")
        return v


class ReadingOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    sensor_type: str
    unit: str
    value: float
    timestamp: datetime


class IngestResult(BaseModel):
    accepted: int
    rejected: int
