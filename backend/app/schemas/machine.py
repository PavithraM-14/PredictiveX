from __future__ import annotations

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

MachineStatusT = Literal["active", "maintenance", "inactive"]
SensorTypeT = Literal["temperature", "vibration", "pressure", "current", "speed", "load"]


class SensorBase(BaseModel):
    sensor_type: SensorTypeT
    unit: str | None = Field(default=None, max_length=16)
    normal_min: float | None = None
    normal_max: float | None = None
    status: Literal["active", "inactive"] = "active"


class SensorCreate(SensorBase):
    machine_id: int

    @model_validator(mode="after")
    def _range(self):
        if self.normal_min is not None and self.normal_max is not None and self.normal_min >= self.normal_max:
            raise ValueError("normal_min must be lower than normal_max")
        return self


class SensorUpdate(BaseModel):
    unit: str | None = Field(default=None, max_length=16)
    normal_min: float | None = None
    normal_max: float | None = None
    status: Literal["active", "inactive"] | None = None


class SensorOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    sensor_id: int
    machine_id: int
    sensor_type: str
    unit: str
    normal_min: float
    normal_max: float
    status: str
    created_at: datetime
    updated_at: datetime


class MachineBase(BaseModel):
    machine_name: str = Field(min_length=1, max_length=128)
    machine_type: str = Field(min_length=1, max_length=64)
    location: str = Field(default="", max_length=128)
    installation_date: date | None = None
    status: MachineStatusT = "active"


class MachineCreate(MachineBase):
    # Optionally create the standard sensor set together with the machine.
    sensor_types: list[SensorTypeT] = Field(default_factory=list)


class MachineUpdate(BaseModel):
    machine_name: str | None = Field(default=None, min_length=1, max_length=128)
    machine_type: str | None = Field(default=None, min_length=1, max_length=64)
    location: str | None = Field(default=None, max_length=128)
    installation_date: date | None = None
    status: MachineStatusT | None = None


class MachineOut(MachineBase):
    model_config = ConfigDict(from_attributes=True)

    machine_id: int
    created_at: datetime
    updated_at: datetime
    sensor_count: int = 0
    # filled from the latest pipeline evaluation (None until the first prediction exists)
    online: bool = False
    last_reading_at: datetime | None = None
    risk_level: str | None = None
    risk_score: float | None = None
    rul_hours: float | None = None
    rul_at_cap: bool | None = None
    anomaly_severity: str | None = None
    open_alerts: int = 0
    assigned_engineer_id: int | None = None
    assigned_engineer_name: str | None = None


class MachineAssign(BaseModel):
    engineer_id: int | None = Field(default=None, description="null clears the assignment")
