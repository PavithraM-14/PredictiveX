"""Live end-to-end role test against a RUNNING stack (not pytest; talks to http://localhost:8000).

    python backend/tests/e2e_roles.py

Admin + 3 engineers (accounts e2e_eng_a/b/c, passwords in backend/tests/e2e_accounts.json - git-ignored). Checks the work-order flow:
the admin creates and assigns work orders; each engineer sees only the machines/alerts/work orders of THEIR open work orders;
start / complete with notes; priority + due date; unassigned and reassigned jobs; live notifications to the right user only;
403s on everything an engineer must not do; the cost/ROI report. Re-runnable.
"""
from __future__ import annotations

import asyncio
import json
import os
import secrets
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

import httpx
import websockets

ROOT = Path(__file__).resolve().parents[2]
API = os.environ.get("E2E_API", "http://localhost:8000")
WS = API.replace("http", "ws") + "/ws"
ACCOUNTS = Path(__file__).with_name("e2e_accounts.json")
results: list[tuple[str, bool, str]] = []


def check(name: str, ok: bool, detail: str = "") -> bool:
    results.append((name, bool(ok), detail))
    print(f"  [{'PASS' if ok else 'FAIL'}] {name}{'  - ' + detail if detail and not ok else ''}")
    return bool(ok)


def env_file() -> dict[str, str]:
    out = {}
    for line in (ROOT / ".env").read_text(encoding="utf-8").splitlines():
        if "=" in line and not line.lstrip().startswith("#"):
            k, v = line.split("=", 1)
            out[k.strip()] = v.strip()
    return out


def login(c: httpx.Client, user: str, pw: str) -> dict:
    r = c.post("/auth/login", json={"username": user, "password": pw})
    r.raise_for_status()
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


async def ws_listen(token: str, seconds: float) -> list[dict]:
    got: list[dict] = []
    async with websockets.connect(WS) as ws:
        await ws.send(json.dumps({"type": "auth", "token": token}))
        end = asyncio.get_event_loop().time() + seconds
        while (left := end - asyncio.get_event_loop().time()) > 0:
            try:
                m = json.loads(await asyncio.wait_for(ws.recv(), timeout=left))
            except asyncio.TimeoutError:
                break
            if m.get("type") == "notification":
                got.append(m)
    return got


def main() -> int:
    env = env_file() if (ROOT / ".env").exists() else {}
    for k, v in (("BOOTSTRAP_ADMIN_USERNAME", "E2E_ADMIN_USER"), ("BOOTSTRAP_ADMIN_PASSWORD", "E2E_ADMIN_PASSWORD")):
        env[k] = os.environ.get(v, env.get(k, ""))  # lets the test target another deployment
    c = httpx.Client(base_url=API, timeout=30)
    admin = login(c, env["BOOTSTRAP_ADMIN_USERNAME"], env["BOOTSTRAP_ADMIN_PASSWORD"])
    accounts = json.loads(ACCOUNTS.read_text()) if ACCOUNTS.exists() else {}

    print("\n== Accounts ==")
    existing = {u["username"]: u for u in c.get("/users", headers=admin).json()}
    eng = {}
    for tag in ("a", "b", "c"):
        name = f"e2e_eng_{tag}"
        pw = accounts.get(name) or secrets.token_urlsafe(12)
        if name not in existing:
            r = c.post("/users", headers=admin, json={"username": name, "email": f"{name}@example.com", "full_name": f"E2E Engineer {tag.upper()}",
                                                      "password": pw, "role": "engineer"})
            r.raise_for_status()
            existing[name] = r.json()
            accounts[name] = pw
        try:
            eng[tag] = {"id": existing[name]["user_id"], "h": login(c, name, accounts.get(name, pw)), "name": name}
        except httpx.HTTPStatusError:  # password was changed by hand: reset it through the API
            accounts[name] = pw
            c.put(f"/users/{existing[name]['user_id']}", headers=admin, json={"password": pw, "is_active": True}).raise_for_status()
            eng[tag] = {"id": existing[name]["user_id"], "h": login(c, name, pw), "name": name}
    ACCOUNTS.write_text(json.dumps(accounts, indent=2))
    check("admin + 3 engineer logins work", True)

    machines = [m for m in c.get("/machines", headers=admin).json() if not m["machine_type"].startswith("Replay")]
    if len(machines) < 4:
        print("need at least 4 machines"); return 2
    m1, m2, m3, m4 = (m["machine_id"] for m in machines[:4])
    due = lambda h: (datetime.now(timezone.utc) + timedelta(hours=h)).isoformat()  # noqa: E731

    def create(machine, engineer=None, **kw):
        body = {"machine_id": machine, "action_type": "inspection", "description": "e2e job", "priority": "MEDIUM", "scheduled_for": due(6), **kw}
        if engineer:
            body["assigned_to_id"] = eng[engineer]["id"]
        return c.post("/maintenance", headers=admin, json=body)

    print("\n== Clean slate ==")
    for wo in c.get("/maintenance/history", headers=admin, params={"limit": 2000}).json():
        if wo["status"] in ("scheduled", "in_progress"):
            c.put(f"/maintenance/{wo['log_id']}", headers=admin, json={"status": "cancelled"}).raise_for_status()
    for t in "abc":
        c.post("/notifications/read-all", headers=eng[t]["h"])
        check(f"engineer {t.upper()} has no machines and no work orders", c.get("/machines", headers=eng[t]["h"]).json() == []
              and [w for w in c.get("/maintenance/history", headers=eng[t]["h"]).json() if w["status"] in ("scheduled", "in_progress")] == [])

    print("\n== Admin creates + assigns work orders (live push) ==")
    async def push_test():
        ta, tb = (eng[t]["h"]["Authorization"].split()[1] for t in "ab")
        la, lb = asyncio.create_task(ws_listen(ta, 4)), asyncio.create_task(ws_listen(tb, 4))
        await asyncio.sleep(1.5)
        r = await asyncio.to_thread(lambda: create(m1, "a", priority="HIGH", description="e2e: replace worn bearing"))
        return r, await la, await lb
    r_a, got_a, got_b = asyncio.run(push_test())
    check("admin creates a work order for A", r_a.status_code == 201, r_a.text[:200])
    wo_a = r_a.json()
    check("work order carries priority, due date, assignee name", wo_a["priority"] == "HIGH" and wo_a["scheduled_for"] and wo_a["assigned_to_name"] == "E2E Engineer A")
    check("live push reaches the assigned engineer only", len(got_a) == 1 and got_a[0]["notification"]["type"] == "work_order" and not got_b, f"{got_a} / {got_b}")
    wo_b = create(m2, "b", priority="LOW").json()
    wo_c3, wo_c4 = create(m3, "c", priority="CRITICAL").json(), create(m4, "c", priority="MEDIUM").json()
    own = {"a": [m1], "b": [m2], "c": [m3, m4]}
    my_wo = {"a": [wo_a["log_id"]], "b": [wo_b["log_id"]], "c": [wo_c3["log_id"], wo_c4["log_id"]]}

    print("\n== Rules an engineer must not break ==")
    check("engineer cannot create work orders (403)", c.post("/maintenance", headers=eng["a"]["h"], json={"machine_id": m1}).status_code == 403)
    check("cannot assign a work order to an admin (400)", c.post("/maintenance", headers=admin, json={"machine_id": m1, "assigned_to_id": existing[env["BOOTSTRAP_ADMIN_USERNAME"]]["user_id"]}).status_code == 400)
    check("engineer cannot edit priority/assignee (403)", c.put(f"/maintenance/{wo_a['log_id']}", headers=eng["a"]["h"], json={"priority": "LOW"}).status_code == 403)
    check("engineer cannot cancel (409)", c.put(f"/maintenance/{wo_a['log_id']}", headers=eng["a"]["h"], json={"status": "cancelled"}).status_code == 409)
    check("engineer cannot complete without starting (409)", c.put(f"/maintenance/{wo_a['log_id']}", headers=eng["a"]["h"], json={"status": "completed"}).status_code == 409)
    check("B cannot touch A's work order (403)", c.put(f"/maintenance/{wo_a['log_id']}", headers=eng["b"]["h"], json={"status": "in_progress"}).status_code == 403)

    print("\n== Isolation per engineer ==")
    for t in "abc":
        h = eng[t]["h"]
        check(f"{t.upper()}: sees exactly its machines", sorted(m["machine_id"] for m in c.get("/machines", headers=h).json()) == sorted(own[t]))
        hist_t = c.get("/maintenance/history", headers=h).json()
        check(f"{t.upper()}: active work orders are exactly its own", sorted(w["log_id"] for w in hist_t if w["status"] in ("scheduled", "in_progress")) == sorted(my_wo[t]))
        check(f"{t.upper()}: history contains only jobs assigned to it", all(w["assigned_to_id"] == eng[t]["id"] for w in hist_t))
        s = c.get("/dashboard/summary", headers=h).json()
        check(f"{t.upper()}: dashboard counts only its machines", s["total_machines"] == len(own[t]))
        al = c.get("/alerts", headers=h, params={"limit": 500}).json()
        check(f"{t.upper()}: alerts only from its machines", all(a["machine_id"] in own[t] for a in al), f"{len(al)} alerts")
        others = [x for x in (m1, m2, m3, m4) if x not in own[t]]
        bad = [(o, p) for o in others for p in ("", "/sensors", "/alerts", "/prediction", "/explanation") if c.get(f"/machines/{o}{p}", headers=h).status_code != 403]
        check(f"{t.upper()}: other machines forbidden (detail, sensors, alerts, prediction, explanation)", not bad, str(bad[:3]))
        check(f"{t.upper()}: admin-only endpoints return 403",
              {c.get(p, headers=h).status_code for p in ("/users", "/reports", "/reports/roi", "/models/metrics")} == {403})
    other_alert = next(iter(c.get("/alerts", headers=admin, params={"machine_id": m2, "limit": 5}).json()), None)
    if other_alert:
        check("A cannot acknowledge / read an alert on B's machine", {c.post(f"/alerts/{other_alert['alert_id']}/acknowledge", headers=eng["a"]["h"]).status_code,
                                                                     c.get(f"/alerts/{other_alert['alert_id']}/explanation", headers=eng["a"]["h"]).status_code} == {403})
    else:
        print("  [SKIP] no alert on machine 2")

    print("\n== Notifications ==")
    for t in "abc":
        ns = c.get("/notifications", headers=eng[t]["h"]).json()
        check(f"{t.upper()}: notified about its work order(s)", len([n for n in ns if n["type"] == "work_order" and not n["is_read"]]) >= len(own[t]), str(ns[:2]))
    nb = c.get("/notifications", headers=eng["b"]["h"]).json()
    check("A cannot mark B's notification (404)", c.post(f"/notifications/{nb[0]['notification_id']}/read", headers=eng["a"]["h"]).status_code == 404)
    c.post("/notifications/read-all", headers=eng["a"]["h"])
    check("read-all clears A's unread count", c.get("/notifications/unread-count", headers=eng["a"]["h"]).json()["count"] == 0)

    print("\n== Work-order lifecycle (A) ==")
    ha = eng["a"]["h"]
    started = c.put(f"/maintenance/{wo_a['log_id']}", headers=ha, json={"status": "in_progress"})
    check("A starts the work order (started_at set)", started.status_code == 200 and started.json()["started_at"])
    check("machine goes to 'maintenance' while in progress", c.get(f"/machines/{m1}", headers=ha).json()["status"] == "maintenance")
    done = c.put(f"/maintenance/{wo_a['log_id']}", headers=ha, json={"status": "completed", "completion_notes": "e2e: bearing replaced, vibration normal"})
    check("A completes with notes", done.status_code == 200 and done.json()["completion_notes"].startswith("e2e") and done.json()["completed_at"])
    check("machine back to 'active'; A's access ends", c.get(f"/machines/{m1}", headers=admin).json()["status"] == "active" and c.get("/machines", headers=ha).json() == [])
    check("A cannot reopen a completed work order (409)", c.put(f"/maintenance/{wo_a['log_id']}", headers=ha, json={"status": "in_progress"}).status_code == 409)
    hist = c.get("/maintenance/history", headers=ha).json()
    check("A keeps the completed job + notes in history", any(w["log_id"] == wo_a["log_id"] and w["status"] == "completed" and w["completion_notes"] for w in hist))
    check("A can no longer open that machine (403)", c.get(f"/machines/{m1}", headers=ha).status_code == 403)
    check("B does not see A's job", all(w["log_id"] != wo_a["log_id"] for w in c.get("/maintenance/history", headers=eng["b"]["h"]).json()))

    print("\n== Unassigned + reassigned work orders ==")
    un = create(m1, None, priority="HIGH").json()
    check("unassigned work order is visible to no engineer", all(m1 not in [m["machine_id"] for m in c.get("/machines", headers=eng[t]["h"]).json()] for t in "abc"))
    check("admin sees it with 0 engineers and 1 open order", (lambda m: m["active_work_orders"] == 1 and m["assigned_engineer_id"] is None)(c.get(f"/machines/{m1}", headers=admin).json()))
    c.put(f"/maintenance/{un['log_id']}", headers=admin, json={"assigned_to_id": eng["b"]["id"]}).raise_for_status()
    check("assigning it gives B access", m1 in [m["machine_id"] for m in c.get("/machines", headers=eng["b"]["h"]).json()])
    c.put(f"/maintenance/{un['log_id']}", headers=admin, json={"assigned_to_id": eng["c"]["id"]}).raise_for_status()
    check("reassigning moves access B -> C", m1 not in [m["machine_id"] for m in c.get("/machines", headers=eng["b"]["h"]).json()]
          and m1 in [m["machine_id"] for m in c.get("/machines", headers=eng["c"]["h"]).json()])
    check("C was notified of the reassignment", any("reassigned" in n["message"] for n in c.get("/notifications", headers=eng["c"]["h"]).json()))
    check("admin can filter work orders by engineer", {w["assigned_to_id"] for w in c.get("/maintenance/history", headers=admin, params={"assigned_to_id": eng["c"]["id"]}).json()} == {eng["c"]["id"]})

    print("\n== Reports / ROI (admin) ==")
    roi = c.get("/reports/roi", headers=admin, params={"monitoring_cost": 1000}).json()
    check("ROI separates measured from estimate", {"measured", "estimate", "assumptions", "disclaimer"} <= roi.keys())
    check("ROI counts the completed work order", roi["measured"]["maintenance_completed"] >= 1)

    passed = sum(1 for _, ok, _ in results if ok)
    print(f"\n{passed}/{len(results)} checks passed")
    for n, ok, d in results:
        if not ok:
            print(f"  FAILED: {n}  {d}")
    return 0 if passed == len(results) else 1


if __name__ == "__main__":
    sys.exit(main())
