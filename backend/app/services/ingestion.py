"""Real-time ingestion service.

Source-agnostic: MQTT, the REST endpoint (or a test) call `submit()`. A single worker thread then
validates against the sensor registry, batch-stores readings, assembles per-machine frames
(ml.preprocessing) and hands each completed frame to the analysis pipeline.

Replacing the simulator by real IoT devices changes nothing here -- they only need to publish the
same payload to MQTT or POST it to /ingest/readings.
"""
from __future__ import annotations

import logging
import queue
import threading
import time
from datetime import datetime, timedelta, timezone
from typing import Callable, Protocol

from sqlalchemy import delete, insert
from sqlalchemy.exc import IntegrityError

from .. import database
from ..config import Settings, get_settings
from ..models import Prediction, SensorReading
from ..schemas.reading import ReadingIn
from . import live_state
from .sensor_cache import sensor_cache
from ml.preprocessing.cleaning import Frame, MachinePreprocessor

logger = logging.getLogger(__name__)


class FrameAnalyzer(Protocol):
    def analyze(self, machine_id: int, frame: Frame, history) -> None: ...


class IngestionService:
    BATCH_MAX = 500

    def __init__(self, settings: Settings | None = None, publish: Callable[[dict], None] | None = None,
                 analyzer: FrameAnalyzer | None = None):
        self.s = settings or get_settings()
        self.publish = publish or (lambda _msg: None)
        self.analyzer = analyzer
        self._q: queue.Queue[ReadingIn] = queue.Queue(maxsize=self.s.ingest_queue_size)
        self._buffer: list[dict] = []
        self._pre: dict[int, MachinePreprocessor] = {}
        self._pre_version = -1
        self._thread: threading.Thread | None = None
        self._stop = threading.Event()
        self._lock = threading.RLock()  # guards process()/flush() when used synchronously in tests
        self._last_purge = 0.0
        self.stats = {"received": 0, "stored": 0, "rejected_unknown": 0, "dropped_inactive": 0,
                      "dropped_queue_full": 0, "frames": 0, "errors": 0}

    # ------------------------------------------------------------------ lifecycle
    def start(self) -> None:
        if self._thread and self._thread.is_alive():
            return
        self._stop.clear()
        self._thread = threading.Thread(target=self._run, name="ingestion-worker", daemon=True)
        self._thread.start()
        logger.info("Ingestion worker started")

    def stop(self) -> None:
        self._stop.set()
        if self._thread:
            self._thread.join(timeout=10)
        self.flush()

    # ------------------------------------------------------------------ public API
    def submit(self, reading: ReadingIn) -> bool:
        try:
            self._q.put_nowait(reading)
            return True
        except queue.Full:
            self.stats["dropped_queue_full"] += 1
            return False

    def process(self, reading: ReadingIn) -> None:
        """Synchronous path (tests / scripts). Same code as the worker."""
        with self._lock:
            self._handle(reading)

    def flush(self) -> None:
        with self._lock:
            if not self._buffer:
                return
            batch, self._buffer = self._buffer, []
        try:
            self._store(batch)
            self.stats["stored"] += len(batch)
        except IntegrityError:
            # a sensor/machine was deleted while its readings were in flight: keep everyone else's readings, drop only those
            by_sensor: dict[int, list[dict]] = {}
            for row in batch:
                by_sensor.setdefault(row["sensor_id"], []).append(row)
            for rows in by_sensor.values():
                try:
                    self._store(rows)
                    self.stats["stored"] += len(rows)
                except IntegrityError:
                    self.stats["dropped_inactive"] += len(rows)
            logger.warning("Dropped readings of sensors that no longer exist (batch of %d)", len(batch))
        except Exception:  # noqa: BLE001
            self.stats["errors"] += 1
            logger.exception("Failed to store %d readings", len(batch))

    @staticmethod
    def _store(rows: list[dict]) -> None:
        with database.SessionLocal() as db:
            db.execute(insert(SensorReading), rows)
            db.commit()

    def reset_state(self) -> None:
        with self._lock:
            self._pre.clear()

    def reset_machine(self, machine_id: int) -> None:
        """Drop a machine's frame history (e.g. after it was repaired)."""
        with self._lock:
            self._pre.pop(machine_id, None)

    # ------------------------------------------------------------------ internals
    def _run(self) -> None:
        last_flush = time.monotonic()
        while not self._stop.is_set():
            try:
                item = self._q.get(timeout=self.s.reading_flush_seconds)
            except queue.Empty:
                item = None
            if item is not None:
                try:
                    with self._lock:
                        self._handle(item)
                except Exception:  # noqa: BLE001 - never kill the worker
                    self.stats["errors"] += 1
                    logger.exception("Error processing reading %s", item)
            now = time.monotonic()
            if len(self._buffer) >= self.BATCH_MAX or now - last_flush >= self.s.reading_flush_seconds:
                self.flush()
                last_flush = now
            if now - self._last_purge > 3600:
                self._last_purge = now
                self._purge_old()
        # drain what is left
        while True:
            try:
                self._handle(self._q.get_nowait())
            except queue.Empty:
                break
        self.flush()

    def _purge_old(self) -> None:
        try:
            cutoff = datetime.now(timezone.utc) - timedelta(days=self.s.reading_retention_days)
            with database.SessionLocal() as db:
                res = db.execute(delete(SensorReading).where(SensorReading.timestamp < cutoff))
                db.commit()
            pcut = datetime.now(timezone.utc) - timedelta(days=self.s.prediction_retention_days)
            with database.SessionLocal() as db:
                pres = db.execute(delete(Prediction).where(Prediction.timestamp < pcut))
                db.commit()
            if res.rowcount or pres.rowcount:
                logger.info("Retention: purged %d readings, %d predictions", res.rowcount, pres.rowcount)
        except Exception:  # noqa: BLE001
            logger.exception("Retention purge failed")

    def _preprocessor(self, machine_id: int) -> MachinePreprocessor:
        if self._pre_version != sensor_cache.version:  # sensor config changed -> refresh ranges
            self._pre_version = sensor_cache.version
            for mid, pre in self._pre.items():
                pre.set_ranges(self._ranges(mid))
        pre = self._pre.get(machine_id)
        if pre is None:
            pre = MachinePreprocessor(self._ranges(machine_id), stale_seconds=self.s.frame_seconds * 3)
            self._pre[machine_id] = pre
        return pre

    @staticmethod
    def _ranges(machine_id: int) -> dict[str, tuple[float, float]]:
        return {i.sensor_type: (i.normal_min, i.normal_max) for i in sensor_cache.for_machine(machine_id) if i.active}

    def _handle(self, r: ReadingIn) -> None:
        self.stats["received"] += 1
        info = sensor_cache.get(r.machine_id, r.sensor_type)
        if info is None:
            self.stats["rejected_unknown"] += 1
            logger.debug("Unknown sensor machine=%s type=%s", r.machine_id, r.sensor_type)
            return
        if not (info.active and info.machine_active):
            self.stats["dropped_inactive"] += 1
            return

        self._buffer.append({"sensor_id": info.sensor_id, "timestamp": r.timestamp, "value": r.value})
        live_state.touch(r.machine_id)
        self.publish({
            "type": "reading", "machine_id": r.machine_id, "sensor_type": r.sensor_type,
            "unit": info.unit, "value": r.value, "timestamp": r.timestamp,
        })

        pre = self._preprocessor(r.machine_id)
        for frame in pre.ingest(r.sensor_type, r.value, r.timestamp, self.s.frame_seconds):
            self.stats["frames"] += 1
            if self.analyzer is not None:
                try:
                    self.analyzer.analyze(r.machine_id, frame, pre.cleaner.history_array())
                except Exception:  # noqa: BLE001
                    self.stats["errors"] += 1
                    logger.exception("Analysis failed for machine %s", r.machine_id)
        if len(self._buffer) >= self.BATCH_MAX:
            self.flush()
