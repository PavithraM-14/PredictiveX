"""Programmatic `alembic upgrade head` so every environment uses the same migrations."""
from __future__ import annotations

import logging

from alembic import command
from alembic.config import Config

from . import REPO_ROOT
from .config import get_settings

logger = logging.getLogger(__name__)


def alembic_config() -> Config:
    cfg = Config(str(REPO_ROOT / "database" / "alembic.ini"))
    cfg.set_main_option("script_location", str(REPO_ROOT / "database" / "migrations"))
    cfg.set_main_option("sqlalchemy.url", get_settings().database_url.replace("%", "%%"))
    return cfg


def upgrade_to_head() -> None:
    logger.info("Applying database migrations")
    command.upgrade(alembic_config(), "head")


if __name__ == "__main__":  # python -m app.migrate
    logging.basicConfig(level=logging.INFO)
    upgrade_to_head()
