from __future__ import annotations

import enum
from datetime import date, datetime

from sqlalchemy import Date, ForeignKey, Index, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from ..database import Base, UTCDateTime, utcnow


class MachineStatus(str, enum.Enum):
    active = "active"
    maintenance = "maintenance"
    inactive = "inactive"


class Machine(Base):
    __tablename__ = "machines"

    machine_id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    machine_name: Mapped[str] = mapped_column(String(128), unique=True, nullable=False)
    machine_type: Mapped[str] = mapped_column(String(64), nullable=False)
    location: Mapped[str] = mapped_column(String(128), nullable=False, default="")
    installation_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    status: Mapped[str] = mapped_column(String(16), nullable=False, default=MachineStatus.active.value)
    # the engineer currently responsible for this machine's maintenance; cleared once their work is completed
    assigned_engineer_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.user_id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False, default=utcnow, onupdate=utcnow)

    sensors = relationship("Sensor", back_populates="machine", cascade="all, delete-orphan", passive_deletes=True)
    predictions = relationship("Prediction", back_populates="machine", cascade="all, delete-orphan", passive_deletes=True)
    alerts = relationship("Alert", back_populates="machine", cascade="all, delete-orphan", passive_deletes=True)
    maintenance_logs = relationship("MaintenanceLog", back_populates="machine", cascade="all, delete-orphan", passive_deletes=True)
    assigned_engineer = relationship("User", foreign_keys=[assigned_engineer_id])

    __table_args__ = (Index("ix_machines_status", "status"), Index("ix_machines_assigned_engineer", "assigned_engineer_id"))
