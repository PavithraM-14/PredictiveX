from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

ActionType = Literal["inspection", "repair", "replacement", "lubrication", "calibration", "other"]
MaintStatus = Literal["scheduled", "in_progress", "completed", "cancelled"]


class MaintenanceCreate(BaseModel):
    machine_id: int
    action_type: ActionType = "inspection"
    description: str = Field(default="", max_length=4000)
    status: MaintStatus = "scheduled"
    scheduled_for: datetime | None = None
    prediction_id: int | None = None
    alert_id: int | None = Field(default=None, description="Acknowledges this alert and links its prediction")


class MaintenanceUpdate(BaseModel):
    action_type: ActionType | None = None
    description: str | None = Field(default=None, max_length=4000)
    status: MaintStatus | None = None
    scheduled_for: datetime | None = None


class MaintenanceOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    log_id: int
    machine_id: int
    machine_name: str | None = None
    user_id: int | None = None
    user_name: str | None = None
    prediction_id: int | None = None
    action_type: str
    description: str
    status: str
    scheduled_for: datetime | None = None
    completed_at: datetime | None = None
    created_at: datetime
    updated_at: datetime
