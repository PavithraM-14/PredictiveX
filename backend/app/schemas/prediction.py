from __future__ import annotations

from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict


class FactorOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    sensor_type: str
    feature_name: str
    observed_value: float | None = None
    z_score: float | None = None
    shap_value: float
    contribution: float
    direction: str
    description: str


class PredictionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    prediction_id: int
    machine_id: int
    timestamp: datetime
    anomaly_score: float
    is_anomaly: bool
    anomaly_severity: str
    rul_hours: float | None = None
    rul_confidence: float | None = None
    rul_at_cap: bool = False
    risk_score: float
    risk_level: str
    recommended_action: str
    snapshot: dict[str, Any] | None = None
    factors: list[FactorOut] = []


class AlertOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    alert_id: int
    machine_id: int
    machine_name: str | None = None
    prediction_id: int | None = None
    alert_type: str
    sensor_type: str | None = None
    severity: str
    message: str
    recommendation: str
    created_at: datetime
    acknowledged: bool
    acknowledged_by: int | None = None
    acknowledged_by_name: str | None = None
    acknowledged_at: datetime | None = None
