"""Admin endpoints: runtime configuration, model analytics, simulator control."""
from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field

from ..config import get_settings
from ..models import User
from ..schemas.config import RuntimeConfig
from ..services import config_store
from ml.evaluation.metrics import load_metrics
from .deps import get_current_user, require_admin

router = APIRouter(tags=["admin"])


# ---------------------------------------------------------------- runtime configuration
@router.get("/settings/runtime", response_model=RuntimeConfig)
def get_runtime_config(_: User = Depends(get_current_user)):
    return config_store.get_config()


@router.put("/settings/runtime", response_model=RuntimeConfig)
def put_runtime_config(cfg: RuntimeConfig, admin: User = Depends(require_admin)):
    return config_store.save_config(cfg, admin.user_id)


@router.post("/settings/runtime/reset", response_model=RuntimeConfig)
def reset_runtime_config(admin: User = Depends(require_admin)):
    return config_store.save_config(RuntimeConfig(), admin.user_id)


# ---------------------------------------------------------------- models
@router.get("/models/status")
def models_status(request: Request, _: User = Depends(get_current_user)):
    s = get_settings()
    reg = request.app.state.registry
    return {**reg.status(), "hours_per_frame": s.hours_per_frame, "frame_seconds": s.frame_seconds,
            "pipeline": getattr(request.app.state, "pipeline").stats}


@router.get("/models/metrics")
def models_metrics(request: Request, _: User = Depends(require_admin)):
    """Measured evaluation results written by the training scripts. Empty until a model has been trained."""
    return load_metrics(request.app.state.registry.models_dir)


@router.post("/models/reload")
def models_reload(request: Request, _: User = Depends(require_admin)):
    request.app.state.registry.load()
    return request.app.state.registry.status()


# ---------------------------------------------------------------- simulator control (demo only)
class SimControl(BaseModel):
    machine_id: int | Literal["all"] = "all"
    mode: Literal["normal", "degradation", "failure"]
    life_frames: float | None = Field(default=None, ge=20, le=5000)
    fault_type: Literal["bearing", "overheat", "pressure"] | None = None


@router.get("/simulator/status")
def simulator_status(request: Request, _: User = Depends(get_current_user)):
    mq = request.app.state.mqtt
    return {"mqtt_connected": bool(mq and mq.connected), "status": (mq.simulator_status if mq else {})}


@router.post("/simulator/control")
def simulator_control(body: SimControl, request: Request, _: User = Depends(require_admin)):
    """Sends a control message over MQTT to the DEMO simulator. Has no effect when real sensors are used."""
    mq = request.app.state.mqtt
    if not (mq and mq.connected):
        raise HTTPException(503, "MQTT broker not connected")
    payload = body.model_dump(exclude_none=True)
    if not mq.publish_control(payload):
        raise HTTPException(502, "Failed to publish control message")
    return {"sent": payload}
