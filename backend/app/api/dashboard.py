from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Request
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..config import get_settings
from ..database import get_db
from ..models import Alert, Machine, User
from ..services.summary import enrich_machines
from .deps import engineer_machine_ids, get_current_user

router = APIRouter(tags=["dashboard"])


@router.get("/dashboard/summary")
def dashboard_summary(request: Request, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    q = select(Machine).order_by(Machine.machine_id)
    if user.role == "engineer":
        q = q.where(Machine.machine_id.in_(engineer_machine_ids(db, user)))
    machines = enrich_machines(db, list(db.scalars(q).all()))
    ids = [m.machine_id for m in machines]
    with_rul = [m for m in machines if m.rul_hours is not None]
    uncapped = [m for m in with_rul if not m.rul_at_cap]
    open_alerts = sum(m.open_alerts for m in machines)
    critical_alerts = (db.scalar(
        select(func.count()).select_from(Alert)
        .where(Alert.acknowledged.is_(False), Alert.severity == "CRITICAL", Alert.machine_id.in_(ids))
    ) or 0) if ids else 0
    registry = getattr(request.app.state, "registry", None)
    return {
        "total_machines": len(machines),
        "machines_online": sum(1 for m in machines if m.online),
        "high_risk": sum(1 for m in machines if m.risk_level in ("HIGH", "CRITICAL")),
        "average_rul_hours": (sum(m.rul_hours for m in with_rul) / len(with_rul)) if with_rul else None,
        "average_rul_uncapped_hours": (sum(m.rul_hours for m in uncapped) / len(uncapped)) if uncapped else None,
        "machines_with_rul": len(with_rul),
        "open_alerts": open_alerts,
        "critical_alerts": critical_alerts,
        "models_ready": bool(registry and registry.ready),
        "hours_per_frame": get_settings().hours_per_frame,
        "frame_seconds": get_settings().frame_seconds,
        "server_time": datetime.now(timezone.utc),
        "machines": machines,
    }
