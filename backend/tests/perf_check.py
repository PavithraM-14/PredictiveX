"""Non-functional check against a RUNNING stack: API latency, concurrency, ingestion throughput, reading -> dashboard (WebSocket) latency.

    python backend/tests/perf_check.py            # writes docs/testing/results/perf.json

Uses a throw-away machine (deleted at the end) so the live demo data is not touched.
Env: PERF_API (default http://localhost:8000), PERF_ADMIN_USER / PERF_ADMIN_PASSWORD, INGEST_API_KEY (or read from .env).
"""
from __future__ import annotations

import asyncio
import json
import os
import statistics as st
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path

import httpx
import websockets

ROOT = Path(__file__).resolve().parents[2]
API = os.environ.get("PERF_API", "http://localhost:8000")
OUT = ROOT / "docs" / "testing" / "results" / "perf.json"


def env_file() -> dict[str, str]:
    out = {}
    p = ROOT / ".env"
    if p.exists():
        for line in p.read_text(encoding="utf-8").splitlines():
            if "=" in line and not line.lstrip().startswith("#"):
                k, v = line.split("=", 1)
                out[k.strip()] = v.strip()
    return out


ENV = env_file()
USER = os.environ.get("PERF_ADMIN_USER", "admin")
PASSWORD = os.environ.get("PERF_ADMIN_PASSWORD", "123456")
KEY = os.environ.get("INGEST_API_KEY") or ENV.get("INGEST_API_KEY", "")
VALUES = {"temperature": 60.0, "vibration": 0.3, "pressure": 3.5, "current": 12.0, "speed": 1500.0, "load": 60.0}


def pct(xs: list[float], p: float) -> float:
    xs = sorted(xs)
    return xs[min(len(xs) - 1, int(round(p / 100 * (len(xs) - 1))))]


def summarize(ms: list[float]) -> dict:
    return {"n": len(ms), "mean_ms": round(st.mean(ms), 1), "p50_ms": round(pct(ms, 50), 1), "p95_ms": round(pct(ms, 95), 1), "max_ms": round(max(ms), 1)}


def timed(c: httpx.Client, path: str, headers: dict) -> float:
    t = time.perf_counter()
    r = c.get(path, headers=headers)
    r.raise_for_status()
    return (time.perf_counter() - t) * 1000


async def live_latency(token: str, machine_id: int, n: int = 40) -> list[float]:
    """Live-chart latency: POST one reading and measure the time until the dashboard WebSocket delivers it."""
    lat: list[float] = []
    async with websockets.connect(API.replace("http", "ws") + "/ws") as ws:
        await ws.send(json.dumps({"type": "auth", "token": token}))
        async with httpx.AsyncClient(base_url=API, timeout=20, headers={"X-API-Key": KEY}) as c:
            for k in range(n):
                ts = datetime.now(timezone.utc).isoformat()
                sent = time.perf_counter()
                (await c.post("/ingest/readings", json=[{"machine_id": machine_id, "sensor_type": "temperature", "value": 60.0 + k % 3, "timestamp": ts}])).raise_for_status()
                try:
                    while True:
                        m = json.loads(await asyncio.wait_for(ws.recv(), timeout=5))
                        if m.get("type") == "reading" and m.get("machine_id") == machine_id:
                            lat.append((time.perf_counter() - sent) * 1000)
                            break
                except asyncio.TimeoutError:
                    pass
                await asyncio.sleep(0.1)
    return lat


def main() -> None:
    res: dict = {"api": API, "when": datetime.now().isoformat(timespec="seconds")}
    with httpx.Client(base_url=API, timeout=30) as c:
        t = time.perf_counter()
        r = c.post("/auth/login", json={"username": USER, "password": PASSWORD})
        r.raise_for_status()
        res["login_ms"] = round((time.perf_counter() - t) * 1000, 1)
        token = r.json()["access_token"]
        h = {"Authorization": f"Bearer {token}"}

        mid = c.post("/machines", headers=h, json={"machine_name": f"Perf-{int(time.time())}", "machine_type": "Pump",
                                                   "sensor_types": list(VALUES)}).json()["machine_id"]
        try:
            res["endpoints"] = {}
            for name, path in [("GET /machines", "/machines"), ("GET /dashboard/summary", "/dashboard/summary"), ("GET /alerts", "/alerts?limit=50"),
                               ("GET /machines/{id}/readings (10 min)", f"/machines/{mid}/readings?minutes=10&max_points=450"),
                               ("GET /reports/roi", "/reports/roi"), ("GET /maintenance/history", "/maintenance/history?limit=100")]:
                timed(c, path, h)  # warm-up
                res["endpoints"][name] = summarize([timed(c, path, h) for _ in range(40)])

            def worker(_):
                with httpx.Client(base_url=API, timeout=30) as cc:
                    return [timed(cc, "/dashboard/summary", h) for _ in range(10)]
            t = time.perf_counter()
            with ThreadPoolExecutor(20) as ex:
                allms = [x for part in ex.map(worker, range(20)) for x in part]
            wall = time.perf_counter() - t
            res["concurrency"] = {"users": 20, "requests": len(allms), "wall_s": round(wall, 2), "req_per_s": round(len(allms) / wall, 1), **summarize(allms)}

            # ingestion throughput: batches of 6 readings for one machine, spread over many sampling instants
            t0 = datetime.now(timezone.utc) - timedelta(hours=1)
            batches, per = 150, len(VALUES)
            lat = []
            start = time.perf_counter()
            with httpx.Client(base_url=API, timeout=30, headers={"X-API-Key": KEY}) as ic:
                for k in range(batches):
                    ts = (t0 + timedelta(seconds=2 * k)).isoformat()
                    body = [{"machine_id": mid, "sensor_type": s, "value": v, "timestamp": ts} for s, v in VALUES.items()]
                    t = time.perf_counter()
                    ic.post("/ingest/readings", json=body).raise_for_status()
                    lat.append((time.perf_counter() - t) * 1000)
            wall = time.perf_counter() - start
            res["ingestion"] = {"batches": batches, "readings": batches * per, "wall_s": round(wall, 2),
                                "readings_per_s": round(batches * per / wall, 1), **summarize(lat)}

            time.sleep(1.5)
            lat = asyncio.run(live_latency(token, mid))
            res["reading_to_dashboard"] = summarize(lat) if lat else {"n": 0}
            res["health"] = c.get("/health").json()
        finally:
            c.delete(f"/machines/{mid}", headers=h)

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(res, indent=2), encoding="utf-8")
    print(json.dumps(res, indent=2))


if __name__ == "__main__":
    main()
