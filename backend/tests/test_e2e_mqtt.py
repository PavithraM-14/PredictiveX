"""Complete pipeline over a REAL MQTT broker:

  simulator machine -> MQTT publish -> MQTTConsumer -> ingestion worker -> preprocessing -> ML ->
  risk/SHAP/alerts -> database -> WebSocket client

A pure-python broker (amqtt) is started inside the test, so no Docker/Mosquitto is required.
Only the React rendering is out of scope here (it is verified in the browser).
"""
import asyncio
import json
import socket
import threading
import time

import numpy as np
import paho.mqtt.client as mqtt
import pytest

from app.config import get_settings
from app.mqtt.client import MQTTConsumer
from ml.config import ANOMALY_MODEL_FILE
from simulator.dev_broker import config as broker_config
from simulator.sim import SimMachine, SimSensor

pytestmark = pytest.mark.skipif(
    not (get_settings().models_path / ANOMALY_MODEL_FILE).exists(), reason="trained models missing")

RANGES = {"temperature": ("°C", 40, 80), "vibration": ("mm/s", 0.1, 0.5), "pressure": ("bar", 2.5, 4.5),
          "current": ("A", 8, 16), "speed": ("rpm", 1400, 1600), "load": ("%", 40, 80)}


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


@pytest.fixture()
def broker():
    from amqtt.broker import Broker

    port = free_port()
    loop = asyncio.new_event_loop()
    ready, holder = threading.Event(), {}

    async def run():
        b = Broker(broker_config("127.0.0.1", port))
        await b.start()
        holder["b"] = b
        ready.set()
        await holder.setdefault("stop", asyncio.Event()).wait()
        await b.shutdown()

    t = threading.Thread(target=lambda: loop.run_until_complete(run()), daemon=True)
    t.start()
    assert ready.wait(20), "broker did not start"
    yield port
    loop.call_soon_threadsafe(holder["stop"].set)
    t.join(10)


def wait_for(cond, timeout, step=0.2):
    end = time.time() + timeout
    while time.time() < end:
        if cond():
            return True
        time.sleep(step)
    return False


def test_simulator_to_dashboard_over_mqtt(client, admin_headers, broker):
    # a machine that exists only in the database
    m = client.post("/machines", headers=admin_headers,
                    json={"machine_name": f"E2E-{time.time_ns()}", "machine_type": "Pump", "sensor_types": list(RANGES)}).json()
    mid = m["machine_id"]
    token = admin_headers["Authorization"].split()[1]

    # backend side: MQTT consumer feeding the app's real ingestion service
    settings = get_settings().model_copy(update={"mqtt_host": "127.0.0.1", "mqtt_port": broker})
    consumer = MQTTConsumer(client.app.state.ingestion, settings)
    consumer.start()
    assert wait_for(lambda: consumer.connected, 10), "backend could not connect to the broker"

    # dashboard side: a real WebSocket client (authenticated like the React app)
    with client.websocket_connect("/ws") as ws:
        ws.send_json({"type": "auth", "token": token})
        assert ws.receive_json()["type"] == "hello"

        # device side: the simulator machine publishes over MQTT only (no DB access)
        pub = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id="e2e-sim")
        pub.connect("127.0.0.1", broker)
        pub.loop_start()
        sim = SimMachine(mid, m["machine_name"], [SimSensor(k, *v) for k, v in RANGES.items()], np.random.default_rng(7),
                         glitch_prob=0.0, fault_type="bearing")

        # tick timestamps are "now" and spaced by one frame, like the real simulator
        from datetime import datetime, timedelta, timezone
        t0 = datetime.now(timezone.utc) - timedelta(minutes=12)
        seen = {"prediction": [], "alert": [], "reading": 0}
        stop = threading.Event()

        def reader():
            while not stop.is_set():
                try:
                    msg = ws.receive_json()
                except Exception:  # noqa: BLE001
                    return
                if msg["type"] == "reading" and msg["machine_id"] == mid:
                    seen["reading"] += 1
                elif msg["type"] in ("prediction", "alert"):
                    body = msg if msg["type"] == "prediction" else msg["alert"]
                    if body.get("machine_id") == mid:
                        seen[msg["type"]].append(msg)

        rt = threading.Thread(target=reader, daemon=True)
        rt.start()

        def publish(n, k0):
            for k in range(n):
                ts = (t0 + timedelta(seconds=2 * (k0 + k))).isoformat().replace("+00:00", "Z")
                for st, v in sim.tick().items():
                    pub.publish(f"predictivex/machines/{mid}/sensors/{st}",
                                json.dumps({"machine_id": mid, "sensor_type": st, "value": v, "timestamp": ts}), qos=1)
                time.sleep(0.02)

        publish(45, 0)                              # normal operation
        sim.set_mode("degradation", life_frames=90)
        publish(100, 45)                            # degradation until failure

        assert wait_for(lambda: len(seen["prediction"]) >= 100 and seen["alert"], 90), seen.keys()
        stop.set()
        pub.loop_stop()
        consumer.stop()

    preds = seen["prediction"]
    assert seen["reading"] > 500
    healthy, end = preds[20:40], preds[-10:]
    assert np.mean([p["risk_score"] for p in end]) > np.mean([p["risk_score"] for p in healthy]) + 0.3
    assert end[-1]["rul_hours"] < healthy[-1]["rul_hours"]
    assert any(p["factors"] for p in end)
    assert seen["alert"][0]["alert"]["alert_id"]

    # persisted end-to-end: readings, predictions with SHAP factors, alerts
    client.app.state.ingestion.flush()
    r = client.get(f"/machines/{mid}/readings?minutes=30&max_points=50&sensor_type=vibration", headers=admin_headers).json()
    assert r["sensors"]["vibration"]["count"] > 100
    assert client.get(f"/machines/{mid}/prediction", headers=admin_headers).json()["risk_level"] in ("MEDIUM", "HIGH", "CRITICAL")
    assert client.get(f"/machines/{mid}/alerts", headers=admin_headers).json()
    assert client.get(f"/machines/{mid}/explanation", headers=admin_headers).json()["prediction"]["factors"]
