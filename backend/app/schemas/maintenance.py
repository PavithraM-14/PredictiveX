from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

ActionType = Literal["inspection", "repair", "replacement", "lubrication", "calibration", "other"]
MaintStatus = Literal["scheduled", "in_progress", "completed", "cancelled"]
Priority = Literal["LOW", "MEDIUM", "HIGH", "CRITICAL"]


class MaintenanceCreate(BaseModel):
    """Create a work order (administrator only)."""
    machine_id: int
    action_type: ActionType = "inspection"
    description: str = Field(default="", max_length=4000)
    status: MaintStatus = "scheduled"
    priority: Priority = "MEDIUM"
    scheduled_for: datetime | None = Field(default=None, description="due date/time")
    assigned_to_id: int | None = Field(default=None, description="engineer who will do the work")
    prediction_id: int | None = None
    alert_id: int | None = Field(default=None, description="Acknowledges this alert and links its prediction")


class MaintenanceUpdate(BaseModel):
    action_type: ActionType | None = None
    description: str | None = Field(default=None, max_length=4000)
    status: MaintStatus | None = None
    priority: Priority | None = None
    scheduled_for: datetime | None = None
    assigned_to_id: int | None = None
    completion_notes: str | None = Field(default=None, max_length=4000)


class MaintenanceOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    log_id: int
    machine_id: int
    machine_name: str | None = None
    machine_type: str | None = None
    user_id: int | None = None
    user_name: str | None = None          # who created the work order
    assigned_to_id: int | None = None
    assigned_to_name: str | None = None   # engineer doing the work
    prediction_id: int | None = None
    action_type: str
    description: str
    status: str
    priority: str = "MEDIUM"
    scheduled_for: datetime | None = None
    started_at: datetime | None = None
    completed_at: datetime | None = None
    completion_notes: str | None = None
    created_at: datetime
    updated_at: datetime
