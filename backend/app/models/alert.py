from __future__ import annotations

from datetime import datetime

from sqlalchemy import Boolean, ForeignKey, Index, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from ..database import Base, UTCDateTime, utcnow


class Alert(Base):
    __tablename__ = "alerts"

    alert_id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    machine_id: Mapped[int] = mapped_column(ForeignKey("machines.machine_id", ondelete="CASCADE"), nullable=False)
    prediction_id: Mapped[int | None] = mapped_column(
        ForeignKey("predictions.prediction_id", ondelete="SET NULL"), nullable=True
    )
    # anomaly_detected | high_risk | critical_rul | abnormal_temperature | abnormal_vibration | abnormal_pressure ...
    alert_type: Mapped[str] = mapped_column(String(48), nullable=False)
    sensor_type: Mapped[str | None] = mapped_column(String(32), nullable=True)
    severity: Mapped[str] = mapped_column(String(16), nullable=False)  # MEDIUM / HIGH / CRITICAL
    message: Mapped[str] = mapped_column(String(512), nullable=False)
    recommendation: Mapped[str] = mapped_column(Text, nullable=False, default="")
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False, default=utcnow, onupdate=utcnow)
    acknowledged: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    acknowledged_by: Mapped[int | None] = mapped_column(ForeignKey("users.user_id", ondelete="SET NULL"), nullable=True)
    acknowledged_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)

    machine = relationship("Machine", back_populates="alerts")
    prediction = relationship("Prediction")
    acknowledged_user = relationship("User", foreign_keys=[acknowledged_by])

    __table_args__ = (
        Index("ix_alerts_machine_created", "machine_id", "created_at"),
        Index("ix_alerts_ack_created", "acknowledged", "created_at"),
        Index("ix_alerts_severity", "severity"),
    )
