from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, ConfigDict


class NotificationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    notification_id: int
    machine_id: int | None = None
    machine_name: str | None = None
    type: str
    message: str
    is_read: bool
    created_at: datetime
