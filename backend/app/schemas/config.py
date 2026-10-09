"""Admin-editable runtime configuration (thresholds for the risk engine and the alert rules)."""
from __future__ import annotations

from pydantic import BaseModel, Field, model_validator


class RiskWeights(BaseModel):
    anomaly: float = Field(0.50, ge=0, le=1)
    rul: float = Field(0.35, ge=0, le=1)
    deviation: float = Field(0.15, ge=0, le=1)

    @model_validator(mode="after")
    def _nonzero(self):
        if self.anomaly + self.rul + self.deviation <= 0:
            raise ValueError("at least one weight must be positive")
        return self


class RiskConfig(BaseModel):
    weights: RiskWeights = RiskWeights()
    medium_threshold: float = Field(0.30, ge=0, le=1)
    high_threshold: float = Field(0.55, ge=0, le=1)
    critical_threshold: float = Field(0.80, ge=0, le=1)
    high_rul_hours: float = Field(72.0, gt=0, description="RUL at or below this forces risk >= HIGH")
    critical_rul_hours: float = Field(24.0, gt=0, description="RUL at or below this forces CRITICAL")

    @model_validator(mode="after")
    def _ordered(self):
        if not (self.medium_threshold < self.high_threshold < self.critical_threshold):
            raise ValueError("thresholds must satisfy medium < high < critical")
        if self.critical_rul_hours >= self.high_rul_hours:
            raise ValueError("critical_rul_hours must be lower than high_rul_hours")
        return self


class AlertConfig(BaseModel):
    sensor_z_threshold: float = Field(1.5, gt=0, description="|deviation| (in normal-range units) for MEDIUM sensor alerts")
    sensor_high_z: float = Field(2.5, gt=0)
    sensor_critical_z: float = Field(3.5, gt=0)
    instability_std_threshold: float = Field(0.45, gt=0, description="rolling std (normal-range units) that counts as unstable")
    persistence_frames: int = Field(3, ge=1, le=50, description="consecutive frames before a sensor alert fires")
    anomaly_min_frames: int = Field(2, ge=1, le=50)
    cooldown_minutes: float = Field(10.0, ge=0, description="quiet period after an alert was acknowledged")

    @model_validator(mode="after")
    def _ordered(self):
        if not (self.sensor_z_threshold < self.sensor_high_z < self.sensor_critical_z):
            raise ValueError("sensor thresholds must satisfy medium < high < critical")
        return self


class RuntimeConfig(BaseModel):
    risk: RiskConfig = RiskConfig()
    alerts: AlertConfig = AlertConfig()
