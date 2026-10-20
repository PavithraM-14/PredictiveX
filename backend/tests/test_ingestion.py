import json
import time
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest
from sqlalchemy import func, select

from app import database
from app.models import SensorReading
from app.mqtt.client import MQTTConsumer
from app.schemas.reading import ReadingIn


@pytest.fixture()
def machine(client, admin_headers):
    name = f"Ing-{time.time_ns()}"
    r = client.post("/machines", headers=admin_headers, json={
        "machine_name": name, "machine_type": "Pump",
        "sensor_types": ["temperature", "vibration", "pressure"]})
    assert r.status_code == 201
    return r.json()["machine_id"]


def _count(machine_id):
    with database.SessionLocal() as db:
        from app.models import Sensor
        ids = select(Sensor.sensor_id).where(Sensor.machine_id == machine_id)
        return db.scalar(select(func.count()).select_from(SensorReading).where(SensorReading.sensor_id.in_(ids)))


def test_reading_payload_validation():
    ok = ReadingIn(machine_id=1, sensor_type="vibration", value=0.5, timestamp="2026-09-18T12:30:00Z")
    assert ok.timestamp.tzinfo is not None
    for bad in (
        dict(machine_id=0, sensor_type="vibration", value=1, timestamp="2026-09-18T12:30:00Z"),
        dict(machine_id=1, sensor_type="flux", value=1, timestamp="2026-09-18T12:30:00Z"),
        dict(machine_id=1, sensor_type="load", value=float("nan"), timestamp="2026-09-18T12:30:00Z"),
        dict(machine_id=1, sensor_type="load", value=1, timestamp=(datetime.now(timezone.utc) + timedelta(days=2)).isoformat()),
    ):
        with pytest.raises(ValueError):
            ReadingIn(**bad)


def test_ingest_stores_readings_and_marks_online(client, machine, admin_headers):
    svc = client.app.state.ingestion
    now = datetime.now(timezone.utc)
    before = _count(machine)
    for i, st in enumerate(["temperature", "vibration", "pressure"]):
        svc.process(ReadingIn(machine_id=machine, sensor_type=st, value=1.0 + i, timestamp=now))
    svc.flush()
    assert _count(machine) == before + 3

    latest = client.get(f"/machines/{machine}/latest", headers=admin_headers).json()
    assert latest["online"] is True
    assert {s["sensor_type"]: s["value"] for s in latest["sensors"]}["pressure"] == 3.0


def test_unknown_machine_or_sensor_is_rejected_not_stored(client, machine):
    svc = client.app.state.ingestion
    rej = svc.stats["rejected_unknown"]
    svc.process(ReadingIn(machine_id=machine, sensor_type="speed", value=1, timestamp=datetime.now(timezone.utc)))  # machine has no speed sensor
    svc.process(ReadingIn(machine_id=987654, sensor_type="load", value=1, timestamp=datetime.now(timezone.utc)))
    assert svc.stats["rejected_unknown"] == rej + 2


def test_rest_ingestion_auth_and_validation(client, machine):
    ts = datetime.now(timezone.utc).isoformat()
    body = [{"machine_id": machine, "sensor_type": "temperature", "value": 60.0, "timestamp": ts}]
    assert client.post("/ingest/readings", json=body).status_code == 401
    assert client.post("/ingest/readings", json=body, headers={"X-API-Key": "wrong"}).status_code == 401
    ok = client.post("/ingest/readings", json=body, headers={"X-API-Key": "test-device-key"})
    assert ok.status_code == 200 and ok.json()["accepted"] == 1
    bad = client.post("/ingest/readings", json=[{**body[0], "sensor_type": "nope"}], headers={"X-API-Key": "test-device-key"})
    assert bad.status_code == 422
    # the worker thread stores it
    deadline = time.time() + 5
    while time.time() < deadline and _count(machine) == 0:
        client.app.state.ingestion.flush()
        time.sleep(0.2)
    assert _count(machine) >= 1


def test_frames_are_assembled_per_machine(client, machine):
    svc = client.app.state.ingestion
    frames_before = svc.stats["frames"]
    t0 = datetime.now(timezone.utc).replace(microsecond=0)
    for k in range(3):  # three sampling instants, all three sensors each
        ts = t0 + timedelta(seconds=2 * k)
        for st in ("temperature", "vibration", "pressure"):
            svc.process(ReadingIn(machine_id=machine, sensor_type=st, value=1.0, timestamp=ts))
    assert svc.stats["frames"] - frames_before == 3


def test_readings_history_endpoint_downsamples(client, machine, admin_headers):
    svc = client.app.state.ingestion
    now = datetime.now(timezone.utc)
    for k in range(60):
        svc.process(ReadingIn(machine_id=machine, sensor_type="vibration", value=0.3 + k / 1000, timestamp=now - timedelta(seconds=60 - k)))
    svc.flush()
    r = client.get(f"/machines/{machine}/readings?minutes=10&max_points=20&sensor_type=vibration", headers=admin_headers).json()
    v = r["sensors"]["vibration"]
    assert v["count"] >= 60 and len(v["points"]) == 20 and v["unit"] == "mm/s"


def _msg(topic, payload):
    return SimpleNamespace(topic=topic, payload=payload if isinstance(payload, bytes) else json.dumps(payload).encode())


def test_mqtt_message_parsing(client, machine):
    class FakeIngestion:
        def __init__(self):
            self.got = []

        def submit(self, r):
            self.got.append(r)
            return True

    ing = FakeIngestion()
    c = MQTTConsumer(ing)
    ts = datetime.now(timezone.utc).isoformat()
    topic = f"predictivex/machines/{machine}/sensors/vibration"

    c._on_message(None, None, _msg(topic, {"machine_id": machine, "sensor_type": "vibration", "value": 0.82, "timestamp": ts}))
    c._on_message(None, None, _msg(topic, {"value": 0.5}))  # identity taken from the topic
    assert len(ing.got) == 2 and ing.got[1].machine_id == machine

    # mismatch, malformed, wrong types -> counted as invalid, never submitted
    c._on_message(None, None, _msg(topic, {"machine_id": machine + 1, "sensor_type": "vibration", "value": 1, "timestamp": ts}))
    c._on_message(None, None, _msg(topic, b"not json"))
    c._on_message(None, None, _msg(topic, {"value": "abc"}))
    assert len(ing.got) == 2 and c.stats["invalid"] == 3


def test_one_deleted_sensor_does_not_lose_the_rest_of_the_batch(client, machine, monkeypatch):
    """A machine deleted while its readings are in flight must only drop its own readings, not other machines' (found by load testing)."""
    from sqlalchemy.exc import IntegrityError

    from app.models import Sensor
    svc = client.app.state.ingestion
    with database.SessionLocal() as db:
        good = db.scalar(select(Sensor.sensor_id).where(Sensor.machine_id == machine))
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    GONE = 987654321
    real_store = svc._store

    def fake_store(rows):
        if any(r["sensor_id"] == GONE for r in rows):
            raise IntegrityError("INSERT", {}, Exception("foreign key constraint fails"))
        real_store(rows)

    monkeypatch.setattr(svc, "_store", fake_store)
    before_stored, before_dropped = svc.stats["stored"], svc.stats["dropped_inactive"]
    with svc._lock:
        svc._buffer.extend([{"sensor_id": good, "timestamp": now, "value": 1.0}, {"sensor_id": GONE, "timestamp": now, "value": 2.0},
                            {"sensor_id": good, "timestamp": now + timedelta(seconds=1), "value": 3.0}])
    svc.flush()
    assert svc.stats["stored"] - before_stored == 2 and svc.stats["dropped_inactive"] - before_dropped == 1
    assert _count(machine) == 2
