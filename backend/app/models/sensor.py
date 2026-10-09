from __future__ import annotations

import enum
from datetime import datetime

from sqlalchemy import BigInteger, Float, ForeignKey, Index, Integer, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from ..database import Base, UTCDateTime, utcnow


class SensorType(str, enum.Enum):
    temperature = "temperature"
    vibration = "vibration"
    pressure = "pressure"
    current = "current"
    speed = "speed"
    load = "load"


# Sensible defaults used when a sensor is created without explicit unit / normal range.
SENSOR_DEFAULTS: dict[str, dict] = {
    "temperature": {"unit": "°C", "normal_min": 40.0, "normal_max": 80.0},
    "vibration": {"unit": "mm/s", "normal_min": 0.10, "normal_max": 0.50},
    "pressure": {"unit": "bar", "normal_min": 2.5, "normal_max": 4.5},
    "current": {"unit": "A", "normal_min": 8.0, "normal_max": 16.0},
    "speed": {"unit": "rpm", "normal_min": 1400.0, "normal_max": 1600.0},
    "load": {"unit": "%", "normal_min": 40.0, "normal_max": 80.0},
}

# SQLite only auto-increments a plain INTEGER primary key.
BigPK = BigInteger().with_variant(Integer, "sqlite")


class Sensor(Base):
    __tablename__ = "sensors"

    sensor_id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    machine_id: Mapped[int] = mapped_column(ForeignKey("machines.machine_id", ondelete="CASCADE"), nullable=False)
    sensor_type: Mapped[str] = mapped_column(String(32), nullable=False)
    unit: Mapped[str] = mapped_column(String(16), nullable=False)
    normal_min: Mapped[float] = mapped_column(Float, nullable=False)
    normal_max: Mapped[float] = mapped_column(Float, nullable=False)
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="active")
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False, default=utcnow, onupdate=utcnow)

    machine = relationship("Machine", back_populates="sensors")
    readings = relationship("SensorReading", back_populates="sensor", cascade="all, delete-orphan", passive_deletes=True)

    __table_args__ = (
        UniqueConstraint("machine_id", "sensor_type", name="uq_sensor_machine_type"),
        Index("ix_sensors_machine_id", "machine_id"),
    )


class SensorReading(Base):
    __tablename__ = "sensor_readings"

    reading_id: Mapped[int] = mapped_column(BigPK, primary_key=True, autoincrement=True)
    sensor_id: Mapped[int] = mapped_column(ForeignKey("sensors.sensor_id", ondelete="CASCADE"), nullable=False)
    timestamp: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)
    value: Mapped[float] = mapped_column(Float, nullable=False)

    sensor = relationship("Sensor", back_populates="readings")

    __table_args__ = (
        # per-sensor time-range scans (charts) ...
        Index("ix_readings_sensor_ts", "sensor_id", "timestamp"),
        # ... and retention purges / global time filters
        Index("ix_readings_ts", "timestamp"),
    )
