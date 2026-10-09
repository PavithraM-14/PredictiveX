from __future__ import annotations

from datetime import datetime

from sqlalchemy import JSON, Boolean, Float, ForeignKey, Index, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from ..database import Base, UTCDateTime, utcnow
from .sensor import BigPK


class Prediction(Base):
    """One pipeline evaluation of a machine (anomaly + RUL + risk)."""

    __tablename__ = "predictions"

    prediction_id: Mapped[int] = mapped_column(BigPK, primary_key=True, autoincrement=True)
    machine_id: Mapped[int] = mapped_column(ForeignKey("machines.machine_id", ondelete="CASCADE"), nullable=False)
    timestamp: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)

    anomaly_score: Mapped[float] = mapped_column(Float, nullable=False)
    is_anomaly: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    anomaly_severity: Mapped[str] = mapped_column(String(16), nullable=False)  # NORMAL/WARNING/HIGH/CRITICAL

    rul_hours: Mapped[float | None] = mapped_column(Float, nullable=True)
    rul_confidence: Mapped[float | None] = mapped_column(Float, nullable=True)
    rul_at_cap: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    risk_score: Mapped[float] = mapped_column(Float, nullable=False)
    risk_level: Mapped[str] = mapped_column(String(16), nullable=False)  # LOW/MEDIUM/HIGH/CRITICAL
    recommended_action: Mapped[str] = mapped_column(Text, nullable=False, default="")

    # snapshot of what the models saw (physical values, z-scores, model versions)
    snapshot: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False, default=utcnow)

    machine = relationship("Machine", back_populates="predictions")
    factors = relationship(
        "AlertFactor", back_populates="prediction", cascade="all, delete-orphan", passive_deletes=True,
        order_by="AlertFactor.contribution.desc()",
    )

    __table_args__ = (
        Index("ix_predictions_machine_ts", "machine_id", "timestamp"),
        Index("ix_predictions_risk_level", "risk_level"),
    )


class AlertFactor(Base):
    """A contributing factor (SHAP-derived) explaining a prediction."""

    __tablename__ = "alert_factors"

    factor_id: Mapped[int] = mapped_column(BigPK, primary_key=True, autoincrement=True)
    prediction_id: Mapped[int] = mapped_column(ForeignKey("predictions.prediction_id", ondelete="CASCADE"), nullable=False)
    sensor_type: Mapped[str] = mapped_column(String(32), nullable=False)
    feature_name: Mapped[str] = mapped_column(String(64), nullable=False)
    observed_value: Mapped[float | None] = mapped_column(Float, nullable=True)  # physical units
    z_score: Mapped[float | None] = mapped_column(Float, nullable=True)  # deviation in normal-range units
    shap_value: Mapped[float] = mapped_column(Float, nullable=False)  # signed sum of SHAP values for the sensor
    contribution: Mapped[float] = mapped_column(Float, nullable=False)  # 0..1 share of total |SHAP|
    direction: Mapped[str] = mapped_column(String(16), nullable=False, default="high")  # high / low
    description: Mapped[str] = mapped_column(String(255), nullable=False, default="")

    prediction = relationship("Prediction", back_populates="factors")

    __table_args__ = (Index("ix_alert_factors_prediction", "prediction_id"),)
