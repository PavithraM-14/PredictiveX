from __future__ import annotations

from datetime import datetime

from sqlalchemy import ForeignKey, Index, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from ..database import Base, UTCDateTime, utcnow


class MaintenanceLog(Base):
    __tablename__ = "maintenance_logs"

    log_id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    machine_id: Mapped[int] = mapped_column(ForeignKey("machines.machine_id", ondelete="CASCADE"), nullable=False)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.user_id", ondelete="SET NULL"), nullable=True)
    prediction_id: Mapped[int | None] = mapped_column(
        ForeignKey("predictions.prediction_id", ondelete="SET NULL"), nullable=True
    )
    action_type: Mapped[str] = mapped_column(String(32), nullable=False)  # inspection/repair/replacement/...
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="scheduled")
    # A maintenance record is a WORK ORDER: user_id = who created it (admin), assigned_to_id = the engineer who does it.
    assigned_to_id: Mapped[int | None] = mapped_column(ForeignKey("users.user_id", ondelete="SET NULL"), nullable=True)
    priority: Mapped[str] = mapped_column(String(16), nullable=False, default="MEDIUM")  # LOW / MEDIUM / HIGH / CRITICAL
    scheduled_for: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)  # due date/time
    started_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    completion_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False, default=utcnow, onupdate=utcnow)

    machine = relationship("Machine", back_populates="maintenance_logs")
    user = relationship("User", foreign_keys=[user_id])
    assignee = relationship("User", foreign_keys=[assigned_to_id])
    prediction = relationship("Prediction")

    __table_args__ = (
        Index("ix_maint_machine_created", "machine_id", "created_at"),
        Index("ix_maint_status", "status"),
        Index("ix_maint_assignee_status", "assigned_to_id", "status"),
    )
