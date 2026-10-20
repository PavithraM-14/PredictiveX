"""Notifications, work-order rules, cost/ROI report, engineer data scoping and API security checks."""
import pytest

from app.security import create_access_token

MACHINE = {"machine_type": "Pump", "sensor_types": ["temperature", "vibration"]}


def _machine(client, headers, name, **extra):
    r = client.post("/machines", headers=headers, json={"machine_name": name, **MACHINE, **extra})
    assert r.status_code == 201, r.text
    return r.json()["machine_id"]


def _login(client, username, password):
    r = client.post("/auth/login", json={"username": username, "password": password})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.fixture(scope="module")
def engineer2(client, admin_headers):
    r = client.post("/users", headers=admin_headers, json={"username": "eng2", "email": "eng2@example.com", "password": "Engineer-pass-2",
                                                         "role": "engineer", "full_name": "Eng Two"})
    assert r.status_code in (201, 409), r.text
    h = _login(client, "eng2", "Engineer-pass-2")
    return h, client.get("/auth/me", headers=h).json()["user_id"]


def _unread(client, headers):
    return client.get("/notifications/unread-count", headers=headers).json()["count"]


# ---------------------------------------------------------------- notifications
def test_assignment_creates_notification_and_read_state(client, admin_headers, engineer_headers, give_work_order):
    mid = _machine(client, admin_headers, "N-Pump 1")
    before = _unread(client, engineer_headers)
    wo = give_work_order(mid, priority="HIGH")

    assert _unread(client, engineer_headers) == before + 1
    latest = client.get("/notifications", headers=engineer_headers).json()[0]
    assert latest["type"] == "work_order" and latest["machine_id"] == mid and f"#{wo['log_id']}" in latest["message"] and not latest["is_read"]

    # notifications are private: the admin's own list does not contain the engineer's message
    assert all(n["notification_id"] != latest["notification_id"] for n in client.get("/notifications", headers=admin_headers).json())
    assert client.post(f"/notifications/{latest['notification_id']}/read", headers=admin_headers).status_code == 404

    assert client.post(f"/notifications/{latest['notification_id']}/read", headers=engineer_headers).json()["is_read"] is True
    assert _unread(client, engineer_headers) == before
    give_work_order(mid)
    assert client.post("/notifications/read-all", headers=engineer_headers).json() == {"ok": True}
    assert _unread(client, engineer_headers) == 0


def test_reassignment_moves_access_and_notifies_new_engineer(client, admin_headers, engineer_headers, engineer2, give_work_order):
    h2, id2 = engineer2
    mid = _machine(client, admin_headers, "N-Pump 2")
    wo = give_work_order(mid)
    assert client.get(f"/machines/{mid}", headers=engineer_headers).status_code == 200
    assert client.get(f"/machines/{mid}", headers=h2).status_code == 403

    before = _unread(client, h2)
    r = client.put(f"/maintenance/{wo['log_id']}", headers=admin_headers, json={"assigned_to_id": id2})
    assert r.status_code == 200 and r.json()["assigned_to_id"] == id2
    assert _unread(client, h2) == before + 1
    assert "reassigned" in client.get("/notifications", headers=h2).json()[0]["message"]
    assert client.get(f"/machines/{mid}", headers=h2).status_code == 200
    assert client.get(f"/machines/{mid}", headers=engineer_headers).status_code == 403


# ---------------------------------------------------------------- work-order rules
def test_work_order_validation_rules(client, admin_headers, engineer_headers, engineer_id):
    mid = _machine(client, admin_headers, "W-Pump 1")
    me_admin = client.get("/auth/me", headers=admin_headers).json()["user_id"]
    ok = {"machine_id": mid, "assigned_to_id": engineer_id}
    assert client.post("/maintenance", headers=admin_headers, json={**ok, "priority": "URGENT"}).status_code == 422   # not a priority
    assert client.post("/maintenance", headers=admin_headers, json={**ok, "machine_id": 999999}).status_code == 404   # unknown machine
    assert client.post("/maintenance", headers=admin_headers, json={**ok, "assigned_to_id": me_admin}).status_code == 400  # only engineers
    assert client.post("/maintenance", headers=admin_headers, json={**ok, "assigned_to_id": 999999}).status_code == 400
    assert client.post("/maintenance", headers=admin_headers, json={"machine_id": mid}).status_code == 201            # unassigned is allowed
    assert client.post("/maintenance", json=ok).status_code == 401


def test_engineer_cannot_touch_a_work_order_that_is_not_theirs(client, admin_headers, engineer_headers, engineer2, give_work_order):
    h2, _ = engineer2
    mid = _machine(client, admin_headers, "W-Pump 2")
    wo = give_work_order(mid)
    assert client.put(f"/maintenance/{wo['log_id']}", headers=h2, json={"status": "in_progress"}).status_code in (403, 404)
    assert all(h["log_id"] != wo["log_id"] for h in client.get("/maintenance/history", headers=h2).json())


# ---------------------------------------------------------------- cost / ROI report
def test_roi_report_is_admin_only_validated_and_honest(client, admin_headers, engineer_headers):
    r = client.get("/reports/roi", headers=admin_headers)
    assert r.status_code == 200
    body = r.json()
    assert {"assumptions", "measured", "estimate", "disclaimer"} <= body.keys()
    assert "not measured on a plant" in body["disclaimer"]
    assert body["estimate"]["gross_benefit"] >= 0

    scaled = client.get("/reports/roi", headers=admin_headers, params={"downtime_cost_per_hour": 5000, "monitoring_cost": 100}).json()
    assert scaled["assumptions"]["downtime_cost_per_hour"] == 5000 and scaled["estimate"]["roi_pct"] is not None
    assert client.get("/reports/roi", headers=admin_headers, params={"failure_share": 1.5}).status_code == 422
    assert client.get("/reports/roi", headers=admin_headers, params={"reactive_repair_cost": -1}).status_code == 422
    assert client.get("/reports/roi", headers=engineer_headers).status_code == 403
    assert client.get("/reports/roi").status_code == 401


# ---------------------------------------------------------------- engineer scoping
def test_engineer_dashboard_only_counts_machines_with_open_work_orders(client, admin_headers, engineer_headers, give_work_order):
    mid = _machine(client, admin_headers, "S-Pump 1")
    _machine(client, admin_headers, "S-Pump 2")  # no work order -> invisible to the engineer
    give_work_order(mid)
    eng = client.get("/dashboard/summary", headers=engineer_headers).json()
    adm = client.get("/dashboard/summary", headers=admin_headers).json()
    visible = {m["machine_id"] for m in client.get("/machines", headers=engineer_headers).json()}
    assert mid in visible and eng["total_machines"] == len(visible) < adm["total_machines"]
    assert {m["machine_id"] for m in eng["machines"]} == visible
    assert client.get("/alerts", headers=engineer_headers).status_code == 200  # scoped list, never an error


# ---------------------------------------------------------------- security
PROTECTED = ["/machines", "/sensors", "/alerts", "/predictions", "/dashboard/summary", "/maintenance/history", "/notifications",
             "/users", "/reports", "/reports/roi", "/auth/me"]


@pytest.mark.parametrize("path", PROTECTED)
def test_every_data_endpoint_requires_a_token(client, path):
    assert client.get(path).status_code == 401


@pytest.mark.parametrize("path", ["/users", "/reports", "/reports/roi", "/reports/export?kind=alerts"])
def test_admin_only_endpoints_reject_engineers(client, engineer_headers, path):
    assert client.get(path, headers=engineer_headers).status_code == 403


def test_forged_tampered_and_expired_tokens_are_rejected(client, admin_headers):
    good = admin_headers["Authorization"].split()[1]
    assert client.get("/auth/me", headers={"Authorization": "Bearer not-a-jwt"}).status_code == 401
    assert client.get("/auth/me", headers={"Authorization": f"Bearer {good[:-3]}abc"}).status_code == 401   # signature changed
    expired, _ = create_access_token(1, "admin", expires_minutes=-5)
    assert client.get("/auth/me", headers={"Authorization": f"Bearer {expired}"}).status_code == 401


def test_sql_injection_and_odd_logins_fail_cleanly(client):
    for u, p in [("admin' OR '1'='1", "x"), ("admin'; DROP TABLE users;--", "x"), ("' OR 1=1 --", "' OR 1=1 --")]:
        assert client.post("/auth/login", json={"username": u, "password": p}).status_code == 401
    assert client.post("/auth/login", json={"username": "", "password": ""}).status_code == 422
    assert client.get("/auth/me", headers=_login(client, "testadmin", "Admin-pass-123")).status_code == 200  # users table intact


def test_deactivated_user_cannot_log_in_or_use_old_token(client, admin_headers):
    r = client.post("/users", headers=admin_headers, json={"username": "gone1", "email": "gone1@example.com", "password": "Gone-pass-123", "role": "engineer"})
    assert r.status_code == 201
    uid, h = r.json()["user_id"], _login(client, "gone1", "Gone-pass-123")
    assert client.put(f"/users/{uid}", headers=admin_headers, json={"is_active": False}).status_code == 200
    assert client.post("/auth/login", json={"username": "gone1", "password": "Gone-pass-123"}).status_code == 401
    assert client.get("/auth/me", headers=h).status_code == 401


def test_brute_force_lockout_after_repeated_failures(client):
    for _ in range(8):
        assert client.post("/auth/login", json={"username": "lockme", "password": "bad"}).status_code == 401
    assert client.post("/auth/login", json={"username": "lockme", "password": "bad"}).status_code == 429


def test_script_in_machine_name_is_returned_as_inert_json_text(client, admin_headers):
    name = "<script>alert(1)</script>"
    r = client.post("/machines", headers=admin_headers, json={"machine_name": name, **MACHINE})
    assert r.status_code == 201 and r.headers["content-type"].startswith("application/json") and r.json()["machine_name"] == name


def test_cors_allows_the_vercel_frontend_and_blocks_other_origins(client):
    def preflight(origin):
        return client.options("/auth/login", headers={"Origin": origin, "Access-Control-Request-Method": "POST",
                                                      "Access-Control-Request-Headers": "content-type"})
    ok = preflight("https://predictive-x.vercel.app")
    assert ok.status_code == 200 and ok.headers["access-control-allow-origin"] == "https://predictive-x.vercel.app"
    assert preflight("https://evil.example.com").status_code == 400
