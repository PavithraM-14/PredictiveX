"""Shared FastAPI dependencies: DB session, current user, role checks."""
from __future__ import annotations

from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Machine, MaintenanceLog, User
from ..security import decode_token

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/auth/token", auto_error=False)


def user_from_token(db: Session, token: str | None) -> User | None:
    if not token:
        return None
    payload = decode_token(token)
    if not payload:
        return None
    try:
        user_id = int(payload["sub"])
    except (KeyError, ValueError):
        return None
    user = db.get(User, user_id)
    if not user or not user.is_active:
        return None
    return user


def get_current_user(token: str | None = Depends(oauth2_scheme), db: Session = Depends(get_db)) -> User:
    user = user_from_token(db, token)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired credentials",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return user


def require_admin(user: User = Depends(get_current_user)) -> User:
    if user.role != "admin":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Administrator role required")
    return user


ACTIVE_WORK_ORDER = ("scheduled", "in_progress")


def engineer_machine_ids(db: Session, user: User) -> list[int]:
    """Machines an engineer may see: those with an open (scheduled / in progress) work order assigned to them."""
    return [mid for (mid,) in db.execute(
        select(MaintenanceLog.machine_id)
        .where(MaintenanceLog.assigned_to_id == user.user_id, MaintenanceLog.status.in_(ACTIVE_WORK_ORDER)).distinct()
    ).all()]


def check_machine_access(db: Session, machine: Machine, user: User) -> None:
    """Engineers may only act on machines they have an open work order for; admins see everything."""
    if user.role == "engineer" and machine.machine_id not in engineer_machine_ids(db, user):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You have no open work order for this machine")
