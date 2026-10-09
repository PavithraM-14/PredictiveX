"""Manual helper: print live dashboard events.  python tests/ws_listen.py [seconds]"""
import asyncio
import json
import os
import sys
import time

import httpx
import websockets

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))
from dotenv import load_dotenv  # noqa: E402

load_dotenv(os.path.join(os.path.dirname(__file__), "..", "..", ".env"))


async def main(seconds: float):
    api = os.environ.get("SIM_API_URL", "http://127.0.0.1:8000")
    tok = httpx.post(f"{api}/auth/login", json={"username": os.environ["SIM_API_USERNAME"], "password": os.environ["SIM_API_PASSWORD"]}).json()["access_token"]
    t_end, last = time.time() + seconds, {}
    async with websockets.connect(api.replace("http", "ws") + "/ws") as ws:
        await ws.send(json.dumps({"type": "auth", "token": tok}))
        while time.time() < t_end:
            try:
                m = json.loads(await asyncio.wait_for(ws.recv(), timeout=5))
            except asyncio.TimeoutError:
                continue
            if m["type"] == "prediction":
                mid = m["machine_id"]
                key = (m["risk_level"], m["anomaly_severity"])
                if last.get(mid) != key or int(time.time()) % 15 == 0:
                    last[mid] = key
                    top = m["factors"][0]["sensor_type"] + f" {m['factors'][0]['contribution']:.2f}" if m["factors"] else "-"
                    rul = "n/a" if m["rul_hours"] is None else f"{m['rul_hours']:.1f}h"
                    print(f"{time.strftime('%H:%M:%S')} m{mid} risk={m['risk_level']:<8} {m['risk_score']:.2f} anom={m['anomaly_score']:.2f} {m['anomaly_severity']:<8} RUL={rul:<7} top={top}", flush=True)
            elif m["type"] == "alert":
                a = m["alert"]
                print(f"{time.strftime('%H:%M:%S')}   ALERT [{a['severity']}] {a['alert_type']}: {a['message']}", flush=True)
            elif m["type"] == "hello":
                print("connected to websocket", flush=True)


asyncio.run(main(float(sys.argv[1]) if len(sys.argv) > 1 else 60))
