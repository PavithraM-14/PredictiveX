"""Replay REAL recorded sensor data (MetroPT-3 air compressor) through MQTT into the live pipeline.

    python -m simulator.replay --csv "data/raw/MetroPT3/MetroPT3(AirCompressor).csv" --start "2020-06-04 12:00"

It publishes exactly like a field device would (same topics / payloads as the simulator), so it demonstrates that
real sensors can replace the simulator with no change to the backend or dashboard. It creates the machine
"MetroPT-3 Compressor (replay)" on first use and sets each sensor's normal range from the healthy history
(0.5-99.5th percentile before the first documented failure).

Mapping: Oil_temperature -> temperature, TP3 -> pressure, Motor_current -> current (the dataset has no
vibration/speed/load). Note: the live risk/RUL scores of this machine come from the default models, which were trained on
simulated data; the validated real-data results are the separate MetroPT-3 benchmark (Settings -> Model analytics).
"""
from __future__ import annotations

import argparse
import json
import logging
import os
import signal
import threading
import time
from datetime import datetime, timezone

import httpx
import pandas as pd
import paho.mqtt.client as mqtt

log = logging.getLogger("replay")
MAPPING = {"temperature": ("Oil_temperature", "°C"), "pressure": ("TP3", "bar"), "current": ("Motor_current", "A")}
MACHINE_NAME = "MetroPT-3 Compressor (replay)"
MACHINE_TYPE = "Replay: Air compressor (MetroPT-3)"   # the demo simulator skips machines of this type
FIRST_FAILURE = "2020-04-18"


def env(name: str, default: str = "") -> str:
    return os.environ.get(name, default)


def ensure_machine(a: argparse.Namespace, ranges: dict[str, tuple[float, float]]) -> int:
    with httpx.Client(base_url=a.api_url, timeout=30) as c:
        r = c.post("/auth/login", json={"username": a.username, "password": a.password})
        r.raise_for_status()
        h = {"Authorization": f"Bearer {r.json()['access_token']}"}
        machine = next((m for m in c.get("/machines", headers=h).json() if m["machine_name"] == MACHINE_NAME), None)
        if machine is None:
            r = c.post("/machines", headers=h, json={"machine_name": MACHINE_NAME, "machine_type": MACHINE_TYPE, "location": "Recorded data",
                                                     "status": "active", "sensor_types": list(MAPPING)})
            r.raise_for_status()
            machine = r.json()
            log.info("created machine %s (id %s)", MACHINE_NAME, machine["machine_id"])
        for s in c.get("/sensors", headers=h).json():
            if s["machine_id"] == machine["machine_id"] and s["sensor_type"] in ranges:
                lo, hi = ranges[s["sensor_type"]]
                c.put(f"/sensors/{s['sensor_id']}", headers=h,
                      json={"unit": MAPPING[s["sensor_type"]][1], "normal_min": lo, "normal_max": hi}).raise_for_status()
        return int(machine["machine_id"])


def main(argv=None) -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--csv", default="data/raw/MetroPT3/MetroPT3(AirCompressor).csv")
    p.add_argument("--start", default="2020-06-04 12:00", help="first recorded timestamp to replay (default: ~22 h before a documented failure)")
    p.add_argument("--interval", type=float, default=2.0, help="seconds between published rows (recorded rows are 10 s apart)")
    p.add_argument("--api-url", default=env("SIM_API_URL", "http://localhost:8000"))
    p.add_argument("--username", default=env("SIM_API_USERNAME"))
    p.add_argument("--password", default=env("SIM_API_PASSWORD"))
    p.add_argument("--mqtt-host", default=env("MQTT_HOST", "localhost"))
    p.add_argument("--mqtt-port", type=int, default=int(env("MQTT_PORT", "1883")))
    p.add_argument("--mqtt-username", default=env("MQTT_USERNAME"))
    p.add_argument("--mqtt-password", default=env("MQTT_PASSWORD"))
    p.add_argument("--topic-prefix", default=env("MQTT_TOPIC_PREFIX", "predictivex"))
    a = p.parse_args(argv)
    if not a.api_url.startswith("http"):
        a.api_url = "http://" + a.api_url
    if not (a.username and a.password):
        raise SystemExit("Set SIM_API_USERNAME / SIM_API_PASSWORD")

    cols = ["timestamp"] + [c for c, _ in MAPPING.values()]
    df = pd.read_csv(a.csv, usecols=cols, parse_dates=["timestamp"]).sort_values("timestamp")
    healthy = df[df["timestamp"] < FIRST_FAILURE]
    ranges = {st: (float(healthy[c].quantile(0.005)), float(healthy[c].quantile(0.995))) for st, (c, _) in MAPPING.items()}
    rows = df[df["timestamp"] >= pd.Timestamp(a.start)].reset_index(drop=True)
    log.info("replaying %d recorded rows from %s; normal ranges from healthy history: %s", len(rows), a.start, ranges)

    machine_id = None
    for _ in range(60):
        try:
            machine_id = ensure_machine(a, ranges)
            break
        except (httpx.HTTPError, OSError) as exc:
            log.warning("API not ready (%s) - retrying...", exc)
            time.sleep(3)
    if machine_id is None:
        raise SystemExit("could not reach the API")

    stop = threading.Event()
    signal.signal(signal.SIGINT, lambda *_: stop.set())
    signal.signal(signal.SIGTERM, lambda *_: stop.set())
    client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id="predictivex-replay")
    if a.mqtt_username:
        client.username_pw_set(a.mqtt_username, a.mqtt_password or None)
    client.connect_async(a.mqtt_host, a.mqtt_port, keepalive=30)
    client.loop_start()

    tick = time.time()
    for i, row in rows.iterrows():
        tick += a.interval
        if stop.wait(max(0.0, tick - time.time())):
            break
        ts = datetime.fromtimestamp(tick, tz=timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")
        for st, (col, _) in MAPPING.items():
            client.publish(f"{a.topic_prefix}/machines/{machine_id}/sensors/{st}",
                           json.dumps({"machine_id": machine_id, "sensor_type": st, "value": float(row[col]), "timestamp": ts}), qos=1)
        if i % 100 == 0:
            log.info("replayed recorded time %s", row["timestamp"])
    client.loop_stop()
    client.disconnect()


if __name__ == "__main__":
    main()
