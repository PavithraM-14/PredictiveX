"""Application settings, loaded from environment variables / .env (never hardcoded)."""
from __future__ import annotations

import logging
import secrets
from functools import lru_cache
from pathlib import Path

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

from . import REPO_ROOT

logger = logging.getLogger(__name__)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(REPO_ROOT / ".env"), env_file_encoding="utf-8", extra="ignore"
    )

    app_name: str = "PredictiveX"
    environment: str = "development"
    log_level: str = "INFO"

    # database -- SQLite default keeps local dev friction-free; Docker uses MySQL.
    database_url: str = f"sqlite:///{(REPO_ROOT / 'predictivex.db').as_posix()}"

    # auth
    jwt_secret: str = ""
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 480
    bootstrap_admin_username: str = ""
    bootstrap_admin_email: str = ""
    bootstrap_admin_password: str = ""
    seed_demo_machines: bool = False

    cors_origins: str = "http://localhost:5173,http://localhost:8080"
    # Extra allowed origins as a regular expression (full match), on top of CORS_ORIGINS. The default accepts this project's
    # Vercel addresses (predictive-x.vercel.app and its per-deployment URLs). Set CORS_ORIGIN_REGEX to an empty value to disable.
    cors_origin_regex: str = r"https://predictive(-[a-z0-9-]+)?\.vercel\.app"

    # mqtt
    mqtt_enabled: bool = True
    mqtt_host: str = "localhost"
    mqtt_port: int = 1883
    mqtt_username: str = ""
    mqtt_password: str = ""
    mqtt_topic_prefix: str = "predictivex"
    ingest_api_key: str = ""

    # pipeline / ml
    models_dir: str = "models"
    frame_seconds: float = Field(default=2.0, gt=0)
    hours_per_frame: float = Field(default=0.5, gt=0)
    inference_enabled: bool = True
    rul_backend: str = "forest"        # forest (default, light) | gru (needs tensorflow) | auto (lower validation MAE wins)
    prediction_store_seconds: float = 10.0
    ingest_queue_size: int = 20000
    reading_flush_seconds: float = 1.0
    reading_retention_days: int = 7
    prediction_retention_days: int = 30
    machine_offline_seconds: float = 30.0

    @model_validator(mode="after")
    def _finalise(self) -> "Settings":
        # hosted databases hand out postgres:// or postgresql:// URLs; SQLAlchemy needs the driver named
        for prefix in ("postgres://", "postgresql://"):
            if self.database_url.startswith(prefix):
                self.database_url = "postgresql+psycopg://" + self.database_url[len(prefix):]

        if not self.jwt_secret:
            # Ephemeral secret: fine for local dev, but tokens die on restart.
            self.jwt_secret = secrets.token_urlsafe(48)
            logger.warning("JWT_SECRET not set - using an ephemeral secret (tokens invalid after restart).")
        return self

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def models_path(self) -> Path:
        p = Path(self.models_dir)
        return p if p.is_absolute() else REPO_ROOT / p


@lru_cache
def get_settings() -> Settings:
    return Settings()
