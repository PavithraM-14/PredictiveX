"""PredictiveX FastAPI application entrypoint."""
from __future__ import annotations

import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from . import database
from .api import admin, alerts, auth, dashboard, machines, maintenance, notifications, predictions, readings, reports, sensors, users
from .config import get_settings
from .migrate import upgrade_to_head
from .ml.registry import ModelRegistry
from .mqtt.client import MQTTConsumer
from .seed import bootstrap_admin, seed_demo_machines
from .services.ingestion import IngestionService
from .services.pipeline import AnalysisPipeline
from .websocket import manager as ws

settings = get_settings()
logging.basicConfig(level=settings.log_level, format="%(asctime)s %(levelname)-7s %(name)s: %(message)s")
logger = logging.getLogger("predictivex")


@asynccontextmanager
async def lifespan(app: FastAPI):
    upgrade_to_head()
    with database.SessionLocal() as db:
        bootstrap_admin(db)
        seed_demo_machines(db)

    ws.manager.bind_loop(asyncio.get_running_loop())
    registry = ModelRegistry(settings.models_path, settings.rul_backend)
    registry.load()
    pipeline = AnalysisPipeline(registry, publish=ws.manager.publish, settings=settings)
    ingestion = IngestionService(settings, publish=ws.manager.publish, analyzer=pipeline)
    app.state.registry, app.state.pipeline, app.state.ingestion = registry, pipeline, ingestion
    ingestion.start()

    app.state.mqtt = None
    if settings.mqtt_enabled:
        consumer = MQTTConsumer(ingestion, settings, publish_event=ws.manager.publish)
        consumer.start()
        app.state.mqtt = consumer

    logger.info("PredictiveX started (env=%s)", settings.environment)
    yield
    if app.state.mqtt:
        app.state.mqtt.stop()
    ingestion.stop()
    logger.info("PredictiveX stopped")


app = FastAPI(
    title="PredictiveX API",
    description="AI-driven predictive maintenance: ingestion, anomaly detection, RUL, explainability, alerts.",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_origin_regex=settings.cors_origin_regex or None,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

for r in (auth.router, users.router, machines.router, sensors.router, readings.router, predictions.router,
          alerts.router, maintenance.router, dashboard.router, reports.router, admin.router, notifications.router, ws.router):
    app.include_router(r)


@app.get("/health", tags=["system"])
def health():
    mq = getattr(app.state, "mqtt", None)
    ing = getattr(app.state, "ingestion", None)
    return {
        "status": "ok",
        "app": settings.app_name,
        "mqtt": {"enabled": settings.mqtt_enabled, "connected": bool(mq and mq.connected)},
        "websocket_clients": ws.manager.client_count,
        "models_ready": bool(getattr(app.state, "registry", None) and app.state.registry.ready),
        "ingestion": ing.stats if ing else None,
    }
