from __future__ import annotations

import logging
import time
from collections import defaultdict

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..database import get_db, utcnow
from ..models import User
from ..schemas.auth import LoginRequest, PasswordChange, ProfileUpdate, TokenResponse, UserOut
from ..security import create_access_token, hash_password, verify_password
from .deps import get_current_user

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/auth", tags=["auth"])

# --- minimal brute-force protection: 8 failures / 5 min per username ---
_FAILS: dict[str, list[float]] = defaultdict(list)
_WINDOW, _MAX_FAILS = 300.0, 8


def _throttled(username: str) -> bool:
    now = time.monotonic()
    _FAILS[username] = [t for t in _FAILS[username] if now - t < _WINDOW]
    return len(_FAILS[username]) >= _MAX_FAILS


def _authenticate(db: Session, username: str, password: str) -> User:
    key = username.lower()
    if _throttled(key):
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Too many failed attempts, try again later")
    user = db.scalar(select(User).where(User.username == username))
    if not user or not user.is_active or not verify_password(password, user.hashed_password):
        _FAILS[key].append(time.monotonic())
        logger.warning("Failed login for %s", username)
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Incorrect username or password")
    _FAILS.pop(key, None)
    user.last_login_at = utcnow()
    db.commit()
    return user


def _token_response(user: User) -> TokenResponse:
    token, expires = create_access_token(user.user_id, user.role)
    return TokenResponse(access_token=token, expires_in=expires, user=UserOut.model_validate(user))


@router.post("/login", response_model=TokenResponse)
def login(body: LoginRequest, db: Session = Depends(get_db)):
    return _token_response(_authenticate(db, body.username, body.password))


@router.post("/token", response_model=TokenResponse, include_in_schema=True, summary="OAuth2 form login (Swagger 'Authorize')")
def login_form(form: OAuth2PasswordRequestForm = Depends(), db: Session = Depends(get_db)):
    return _token_response(_authenticate(db, form.username, form.password))


@router.post("/logout", status_code=204)
def logout(_: User = Depends(get_current_user)):
    """JWTs are stateless: the client discards the token. Endpoint exists so logout is auditable."""
    logger.info("User logged out")
    return None


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(get_current_user)):
    return user


@router.put("/me", response_model=UserOut)
def update_profile(body: ProfileUpdate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if body.email is not None:
        user.email = body.email
    if body.full_name is not None:
        user.full_name = body.full_name
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "Email already in use")
    return user


@router.post("/change-password", status_code=204)
def change_password(body: PasswordChange, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if not verify_password(body.current_password, user.hashed_password):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Current password is incorrect")
    user.hashed_password = hash_password(body.new_password)
    db.commit()
    return None
