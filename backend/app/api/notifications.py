from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Machine, Notification, User
from ..schemas.notification import NotificationOut
from .deps import get_current_user

router = APIRouter(prefix="/notifications", tags=["notifications"])


def _out(db: Session, rows: list[Notification]) -> list[NotificationOut]:
    names = {m.machine_id: m.machine_name for m in db.query(Machine.machine_id, Machine.machine_name).all()}
    out = []
    for n in rows:
        o = NotificationOut.model_validate(n)
        o.machine_name = names.get(n.machine_id)
        out.append(o)
    return out


@router.get("", response_model=list[NotificationOut])
def list_notifications(limit: int = 50, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    rows = db.scalars(
        select(Notification).where(Notification.user_id == user.user_id)
        .order_by(Notification.notification_id.desc()).limit(limit)
    ).all()
    return _out(db, rows)


@router.get("/unread-count")
def unread_count(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    n = db.scalar(
        select(func.count()).select_from(Notification).where(Notification.user_id == user.user_id, Notification.is_read.is_(False))
    ) or 0
    return {"count": n}


@router.post("/{notification_id}/read", response_model=NotificationOut)
def mark_read(notification_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    n = db.get(Notification, notification_id)
    if not n or n.user_id != user.user_id:
        raise HTTPException(404, "Notification not found")
    if not n.is_read:
        n.is_read = True
        db.commit()
    return _out(db, [n])[0]


@router.post("/read-all")
def mark_all_read(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    db.execute(
        update(Notification).where(Notification.user_id == user.user_id, Notification.is_read.is_(False)).values(is_read=True)
    )
    db.commit()
    return {"ok": True}
