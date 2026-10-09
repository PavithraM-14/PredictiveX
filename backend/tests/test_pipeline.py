"""End-to-end behaviour of the analysis pipeline with the real trained models (no mocks):
simulated readings -> ingestion -> preprocessing -> anomaly + RUL -> SHAP -> risk -> alerts -> DB/API."""
from datetime import datetime, timedelta, timezone

import numpy as np
import pytest

from app.config import get_settings
from app.schemas.reading import ReadingIn
from ml.config import ANOMALY_MODEL_FILE, SENSOR_ORDER
from ml.data_generation.degradation import MachineSignalGenerator
from ml.preprocessing.cleaning import from_z

pytestmark = pytest.mark.skipif(
    not (get_settings().models_path / ANOMALY_MODEL_FILE).exists(),
    reason="trained models missing - run: python -m ml.training.train_anomaly_model && python -m ml.training.train_rul_model",
)

DEFAULTS = {"temperature": (40, 80), "vibration": (0.1, 0.5), "pressure": (2.5, 4.5),
            "current": (8, 16), "speed": (1400, 1600), "load": (40, 80)}


@pytest.fixture()
def rig(client, admin_headers):
    name = f"Pipe-{np.random.randint(1e9)}"
    m = client.post("/machines", headers=admin_headers, json={"machine_name": name, "machine_type": "Pump", "sensor_types": list(SENSOR_ORDER)}).json()
    events = []
    pipe = client.app.state.pipeline
    old = pipe.publish
    pipe.publish = events.append
    pipe.reset_machine(m["machine_id"])
    yield m["machine_id"], events, client.app.state.ingestion
    pipe.publish = old


def feed(svc, machine_id, gen, n, t0, k0):
    """Push n simulator frames through the ingestion path (one reading per sensor per frame)."""
    for k in range(n):
        z = gen.step()
        ts = t0 + timedelta(seconds=2 * (k0 + k))
        for i, st in enumerate(SENSOR_ORDER):
            lo, hi = DEFAULTS[st]
            svc.process(ReadingIn(machine_id=machine_id, sensor_type=st, value=from_z(float(z[i]), lo, hi), timestamp=ts))
    return k0 + n


def preds(events):
    return [e for e in events if e["type"] == "prediction"]


def test_healthy_machine_stays_low_risk_without_alerts(client, rig):
    mid, events, svc = rig
    gen = MachineSignalGenerator(np.random.default_rng(11), fault_type="bearing")
    feed(svc, mid, gen, 90, datetime.now(timezone.utc) - timedelta(minutes=10), 0)
    p = preds(events)
    assert len(p) > 60
    late = p[20:]
    assert np.mean([e["risk_level"] == "LOW" for e in late]) > 0.9
    assert not [e for e in events if e["type"] == "alert"]
    assert all(e["rul_hours"] is not None for e in p[15:])  # RUL comes from the model once the window is warm


def test_degradation_raises_risk_lowers_rul_explains_and_alerts(client, rig, admin_headers):
    mid, events, svc = rig
    gen = MachineSignalGenerator(np.random.default_rng(12), fault_type="bearing")
    t0 = datetime.now(timezone.utc) - timedelta(minutes=15)
    k = feed(svc, mid, gen, 50, t0, 0)
    gen.start_degradation(life_frames=140)
    feed(svc, mid, gen, 150, t0, k)

    p = preds(events)
    healthy_phase, late = p[15:45], p[-15:]
    assert late[-1]["risk_level"] in ("HIGH", "CRITICAL")
    assert np.mean([e["risk_score"] for e in late]) > np.mean([e["risk_score"] for e in healthy_phase]) + 0.3
    # RUL predicted by the model shrinks as the machine degrades
    assert np.mean([e["rul_hours"] for e in late]) < np.mean([e["rul_hours"] for e in healthy_phase]) - 20

    # SHAP-derived factors: real values, normalised shares, bearing fault -> vibration (or temperature) leads
    withf = [e for e in late if e["factors"]]
    assert withf
    f = withf[-1]["factors"]
    assert abs(sum(x["contribution"] for x in f) - 1.0) < 0.05 or sum(x["contribution"] for x in f) <= 1.0001
    assert f[0]["sensor_type"] in ("vibration", "temperature")
    assert f[0]["contribution"] >= f[-1]["contribution"] and f[0]["observed_value"] is not None
    assert "inspect" in withf[-1]["recommended_action"].lower() or "maintenance" in withf[-1]["recommended_action"].lower()

    # alerts were generated + are stored and retrievable
    alerts = [e["alert"] for e in events if e["type"] == "alert"]
    assert {a["alert_type"] for a in alerts} & {"anomaly_detected", "high_risk", "abnormal_vibration", "abnormal_temperature"}
    r = client.get(f"/machines/{mid}/alerts", headers=admin_headers)
    assert r.status_code == 200 and len(r.json()) == len(alerts)
    # de-duplication: far fewer alerts than frames
    assert len(alerts) < 25

    # persisted prediction + factors + API views
    pr = client.get(f"/machines/{mid}/prediction", headers=admin_headers)
    assert pr.status_code == 200 and pr.json()["risk_level"] in ("MEDIUM", "HIGH", "CRITICAL")
    ex = client.get(f"/machines/{mid}/explanation", headers=admin_headers).json()
    assert ex["prediction"]["factors"] and ex["machine"]["machine_id"] == mid
    assert client.get(f"/machines/{mid}/rul", headers=admin_headers).json()["horizon_hours"] > 0


def test_acknowledge_and_schedule_maintenance_flow(client, rig, admin_headers, engineer_headers):
    mid, events, svc = rig
    gen = MachineSignalGenerator(np.random.default_rng(13), fault_type="overheat")
    t0 = datetime.now(timezone.utc) - timedelta(minutes=15)
    k = feed(svc, mid, gen, 40, t0, 0)
    gen.start_degradation(life_frames=100)
    feed(svc, mid, gen, 110, t0, k)

    alerts = client.get(f"/machines/{mid}/alerts?acknowledged=false", headers=engineer_headers).json()
    assert alerts
    a = alerts[0]
    ack = client.post(f"/alerts/{a['alert_id']}/acknowledge", headers=engineer_headers)
    assert ack.status_code == 200 and ack.json()["acknowledged"] and ack.json()["acknowledged_by"] is not None

    m = client.post("/maintenance", headers=engineer_headers, json={
        "machine_id": mid, "action_type": "inspection", "description": "Inspect cooling loop",
        "scheduled_for": (datetime.now(timezone.utc) + timedelta(hours=6)).isoformat(), "alert_id": a["alert_id"]})
    assert m.status_code == 201 and m.json()["user_name"]
    hist = client.get(f"/maintenance/history?machine_id={mid}", headers=engineer_headers).json()
    assert len(hist) == 1 and hist[0]["status"] == "scheduled"

    # completing it returns the machine to service and resets the pipeline state
    done = client.put(f"/maintenance/{m.json()['log_id']}", headers=engineer_headers, json={"status": "completed"})
    assert done.status_code == 200 and done.json()["completed_at"]

    rep = client.get(f"/reports?machine_id={mid}", headers=engineer_headers).json()
    assert rep["summary"]["maintenance_actions"] == 1 and rep["summary"]["alerts"] >= 1
    csv = client.get(f"/reports/export?kind=maintenance&machine_id={mid}", headers=engineer_headers)
    assert csv.status_code == 200 and "Inspect cooling loop" in csv.text
