"""Sensor simulator CLI.

    python -m simulator.run --machines 4 --interval 2 --scenario demo

Machines and their sensors (types, units, normal ranges) are read from the PredictiveX API so the
simulator always matches the database. Readings are published over MQTT (default) or, with
--transport rest, posted in batches to POST /ingest/readings (no broker needed; e.g. to a hosted API):

    python -m simulator.run --transport rest --api-url https://your-api.example.com \
        --username admin --password ... --ingest-key <INGEST_API_KEY>

With REST there is no control channel, so a machine is not told to "recover" when its work order is completed.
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
import numpy as np
import paho.mqtt.client as mqtt

from simulator.sim import MODES, SimMachine, SimSensor

log = logging.getLogger("simulator")
REFRESH_SECONDS = 30  # how often the machine list is re-read, so machines added in the UI start reporting


def env(name: str, default: str = "") -> str:
    return os.environ.get(name, default)


def parse_args(argv=None) -> argparse.Namespace:
    p = argparse.ArgumentParser(description="PredictiveX demo sensor simulator (publishes via MQTT or REST)")
    p.add_argument("--api-url", default=env("SIM_API_URL", "http://localhost:8000"))
    p.add_argument("--username", default=env("SIM_API_USERNAME"))
    p.add_argument("--password", default=env("SIM_API_PASSWORD"))
    p.add_argument("--transport", choices=("mqtt", "rest"), default=env("SIM_TRANSPORT", "mqtt"),
                   help="mqtt (default) publishes to the broker; rest posts batches to /ingest/readings")
    p.add_argument("--ingest-key", default=env("INGEST_API_KEY"), help="X-API-Key for --transport rest (the API's INGEST_API_KEY)")
    p.add_argument("--mqtt-host", default=env("MQTT_HOST", "localhost"))
    p.add_argument("--mqtt-port", type=int, default=int(env("MQTT_PORT", "1883")))
    p.add_argument("--mqtt-username", default=env("MQTT_USERNAME"))
    p.add_argument("--mqtt-password", default=env("MQTT_PASSWORD"))
    p.add_argument("--topic-prefix", default=env("MQTT_TOPIC_PREFIX", "predictivex"))
    p.add_argument("--machines", type=int, default=0, help="simulate only the first N machines (0 = all)")
    p.add_argument("--machine-ids", default="", help="comma separated machine ids to simulate")
    p.add_argument("--sensors", default="", help="restrict to sensor types, e.g. temperature,vibration")
    p.add_argument("--interval", type=float, default=float(env("SIM_INTERVAL_SECONDS", "2")), help="sampling interval [s]")
    p.add_argument("--mode", choices=MODES, default="normal", help="initial mode of every machine")
    p.add_argument("--scenario", choices=("none", "demo"), default="none",
                   help="demo: everything normal, then one machine degrades after --demo-delay seconds")
    p.add_argument("--demo-delay", type=float, default=60.0)
    p.add_argument("--demo-target", type=int, default=0, help="machine id that degrades in the demo (default: first)")
    p.add_argument("--life-frames", type=float, default=200.0,
                   help="frames from degradation onset to failure (1 frame = HOURS_PER_FRAME operating hours)")
    p.add_argument("--dropout", type=float, default=0.01, help="probability a single reading is not sent")
    p.add_argument("--glitch", type=float, default=0.004, help="probability of a single-sample sensor spike")
    p.add_argument("--seed", type=int, default=None)
    p.add_argument("--duration", type=float, default=0.0, help="stop after N seconds (0 = run forever)")
    a = p.parse_args(argv)
    if not a.api_url.startswith("http"):  # e.g. Render private network hands out "host:port"
        a.api_url = "http://" + a.api_url
    if a.transport == "rest" and not a.ingest_key:
        raise SystemExit("--transport rest needs the API's device key: set INGEST_API_KEY or pass --ingest-key")
    return a


def fetch_machines(a: argparse.Namespace, rng: np.random.Generator) -> list[SimMachine]:
    if not (a.username and a.password):
        raise SystemExit("Set SIM_API_USERNAME / SIM_API_PASSWORD (or --username/--password) so the simulator can read the machine list")
    with httpx.Client(base_url=a.api_url, timeout=15) as c:
        r = c.post("/auth/login", json={"username": a.username, "password": a.password})
        r.raise_for_status()
        h = {"Authorization": f"Bearer {r.json()['access_token']}"}
        machines = c.get("/machines", headers=h).json()
        sensors = c.get("/sensors", headers=h).json()
    wanted = {int(x) for x in a.machine_ids.split(",") if x.strip()}
    allowed_sensors = {x.strip() for x in a.sensors.split(",") if x.strip()}
    out: list[SimMachine] = []
    for m in machines:
        if m["status"] != "active" or (wanted and m["machine_id"] not in wanted):
            continue
        if m["machine_type"].startswith("Replay"):  # fed by simulator.replay with recorded real data, never simulated
            continue
        ss = [SimSensor(s["sensor_type"], s["unit"], s["normal_min"], s["normal_max"])
              for s in sensors if s["machine_id"] == m["machine_id"] and s["status"] == "active"
              and (not allowed_sensors or s["sensor_type"] in allowed_sensors)]
        if ss:
            out.append(SimMachine(m["machine_id"], m["machine_name"], ss, np.random.default_rng(rng.integers(2**31)),
                                  glitch_prob=a.glitch))
    if a.machines:
        out = out[: a.machines]
    return out


class Simulator:
    def __init__(self, a: argparse.Namespace, machines: list[SimMachine]):
        self.a = a
        self.machines = {m.machine_id: m for m in machines}
        self.rng = np.random.default_rng(a.seed)
        self.stop = threading.Event()
        self.client = None
        self.http = None
        self.posted = self.post_failures = 0
        if a.transport == "rest":
            self.http = httpx.Client(base_url=a.api_url, timeout=20, headers={"X-API-Key": a.ingest_key})
        else:
            self.client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id="predictivex-simulator")
            if a.mqtt_username:
                self.client.username_pw_set(a.mqtt_username, a.mqtt_password or None)
            self.client.on_connect = self._on_connect
            self.client.on_message = self._on_message
            self.client.reconnect_delay_set(1, 15)
            self.client.max_inflight_messages_set(200)
        self.control_topic = f"{a.topic_prefix}/simulator/control"
        self.status_topic = f"{a.topic_prefix}/simulator/status"

    # ---- MQTT
    def _on_connect(self, client, userdata, flags, rc, props=None):
        log.info("MQTT connected (%s)", rc)
        client.subscribe(self.control_topic, qos=1)

    def _on_message(self, client, userdata, msg):
        if msg.topic != self.control_topic:  # some brokers replay retained messages of other topics
            return
        try:
            cmd = json.loads(msg.payload)
            mode = cmd["mode"]
            target = cmd.get("machine_id", "all")
            life = float(cmd.get("life_frames", self.a.life_frames))
            for m in self.machines.values():
                if target in ("all", m.machine_id):
                    m.set_mode(mode, life_frames=life, fault_type=cmd.get("fault_type"))
                    log.info("machine %s (%s) -> %s", m.machine_id, m.name, mode)
        except (KeyError, ValueError, TypeError) as exc:
            log.warning("Bad control message %r: %s", msg.payload[:200], exc)

    def post_batch(self, batch: list[dict]) -> None:
        """REST transport: one request per tick. A failed request is logged and skipped so a slow or restarting API never stops the run."""
        if not batch:
            return
        try:
            r = self.http.post("/ingest/readings", json=batch)
            if r.status_code == 401:
                raise SystemExit("The API rejected the device key (401). Use the INGEST_API_KEY value from the API's environment.")
            r.raise_for_status()
            self.posted += 1
            if self.posted == 1 or self.posted % 30 == 0:
                log.info("REST ingest ok: %s (batches posted: %d)", r.json(), self.posted)
        except httpx.HTTPError as exc:
            self.post_failures += 1
            log.warning("REST ingest failed (%s) - skipping this tick (%d failures so far)", exc, self.post_failures)

    def refresh_machines(self) -> None:
        """Pick up machines added (or removed) in PredictiveX while the simulator is running."""
        try:
            fresh = {m.machine_id: m for m in fetch_machines(self.a, self.rng)}
        except (httpx.HTTPError, OSError, SystemExit) as exc:
            log.warning("Could not refresh the machine list (%s) - keeping the current one", exc)
            return
        for mid in [i for i in self.machines if i not in fresh]:
            log.info("machine %s (%s) no longer exists - stopped simulating it", mid, self.machines.pop(mid).name)
        for mid, m in fresh.items():
            if mid not in self.machines:
                m.set_mode(self.a.mode, life_frames=self.a.life_frames)
                self.machines[mid] = m
                log.info("machine %s (%s) added - now simulating it", mid, m.name)

    def publish_status(self) -> None:
        if self.client is None:
            return
        payload = {
            "interval": self.a.interval, "time": datetime.now(timezone.utc).isoformat(),
            "machines": [m.status() for m in self.machines.values()],
        }
        self.client.publish(self.status_topic, json.dumps(payload), qos=0, retain=True)

    # ---- main loop
    def run(self) -> None:
        a = self.a
        for m in self.machines.values():
            m.set_mode(a.mode, life_frames=a.life_frames)
        if self.client is not None:
            self.client.connect_async(a.mqtt_host, a.mqtt_port, keepalive=30)
            self.client.loop_start()
        log.info("Simulating %d machines every %.1fs over %s (%s)", len(self.machines), a.interval, a.transport.upper(),
                 ", ".join(m.name for m in self.machines.values()))

        start = time.time()
        # timestamps use the scheduled tick time, so frame cadence stays exact despite scheduling jitter
        tick_time = np.floor(start / a.interval) * a.interval + a.interval
        demo_done = a.scenario != "demo"
        next_refresh = start + REFRESH_SECONDS
        while not self.stop.is_set():
            delay = tick_time - time.time()
            if delay > 0 and self.stop.wait(delay):
                break
            ts = datetime.fromtimestamp(tick_time, tz=timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")
            tick_time += a.interval

            if not demo_done and time.time() - start >= a.demo_delay:
                target = self.machines.get(a.demo_target) or next(iter(self.machines.values()))
                target.set_mode("degradation", life_frames=a.life_frames)
                log.info("DEMO: %s starts degrading", target.name)
                demo_done = True

            if time.time() >= next_refresh:
                next_refresh = time.time() + REFRESH_SECONDS
                self.refresh_machines()

            batch: list[dict] = []
            for m in self.machines.values():
                for st, value in m.tick().items():
                    if self.rng.random() < a.dropout:
                        continue
                    payload = {"machine_id": m.machine_id, "sensor_type": st, "value": value, "timestamp": ts}
                    if self.client is not None:
                        self.client.publish(f"{a.topic_prefix}/machines/{m.machine_id}/sensors/{st}", json.dumps(payload), qos=1)
                    else:
                        batch.append(payload)
            if self.http is not None:
                self.post_batch(batch)
            self.publish_status()
            if a.duration and time.time() - start >= a.duration:
                break
        if self.client is not None:
            self.client.loop_stop()
            self.client.disconnect()
        if self.http is not None:
            self.http.close()


def main(argv=None) -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    a = parse_args(argv)
    rng = np.random.default_rng(a.seed)
    # wait for the API (docker-compose start order)
    machines: list[SimMachine] = []
    for attempt in range(60):
        try:
            machines = fetch_machines(a, rng)
            break
        except (httpx.HTTPError, OSError) as exc:
            log.warning("API not ready (%s) - retrying...", exc)
            time.sleep(3)
    if not machines:
        raise SystemExit("No active machines with sensors found - create machines in PredictiveX first")
    sim = Simulator(a, machines)
    signal.signal(signal.SIGINT, lambda *_: sim.stop.set())
    signal.signal(signal.SIGTERM, lambda *_: sim.stop.set())
    sim.run()


if __name__ == "__main__":
    main()
