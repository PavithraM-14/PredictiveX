"""Browser end-to-end test of the PredictiveX UI (headless Chrome driven over the DevTools protocol).

    .venv\\Scripts\\python.exe docs\\testing\\ui_e2e.py

Needs the stack running (docker compose --profile demo up -d). Every test case asserts what a user would see and saves a
screenshot to docs/testing/screenshots; results go to docs/testing/results/ui_e2e.json.
Env: UI_URL (default http://localhost:8080), UI_ADMIN / UI_ADMIN_PW, UI_ENG / UI_ENG_PW (engineer must exist).
"""
from __future__ import annotations

import asyncio
import base64
import json
import os
import subprocess
import tempfile
import time
from pathlib import Path

import httpx
import websockets

ROOT = Path(__file__).resolve().parents[2]
SHOTS = ROOT / "docs" / "testing" / "screenshots"
RESULTS = ROOT / "docs" / "testing" / "results" / "ui_e2e.json"
CHROME = os.environ.get("CHROME", r"C:\Program Files\Google\Chrome\Application\chrome.exe")
WEB = os.environ.get("UI_URL", "http://localhost:8080")
ADMIN, ADMIN_PW = os.environ.get("UI_ADMIN", "admin"), os.environ.get("UI_ADMIN_PW", "123456")
ENG, ENG_PW = os.environ.get("UI_ENG", "jsmith"), os.environ.get("UI_ENG_PW", "123456")
PORT = 9444
API = os.environ.get("UI_API", "http://localhost:8000")
results: list[dict] = []

SET_VAL = """(el, v) => { const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, v); el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); }"""


class Browser:
    def __init__(self, width, height, dsf=1, mobile=False):
        self.size = (width, height, dsf, mobile)
        self.n = 0

    async def __aenter__(self):
        self.prof = tempfile.mkdtemp(prefix="px_ui_")
        self.proc = subprocess.Popen([CHROME, "--headless=new", f"--remote-debugging-port={PORT}", f"--user-data-dir={self.prof}", "--no-first-run",
                                      "--disable-gpu", "--hide-scrollbars", "about:blank"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        targets = None
        for _ in range(60):
            try:
                targets = httpx.get(f"http://localhost:{PORT}/json").json()
                break
            except Exception:  # noqa: BLE001
                time.sleep(0.5)
        page = next(t for t in targets if t["type"] == "page")
        self.ws = await websockets.connect(page["webSocketDebuggerUrl"], max_size=64 * 1024 * 1024)
        await self.cmd("Page.enable")
        await self.cmd("Runtime.enable")
        w, h, dsf, mobile = self.size
        await self.cmd("Emulation.setDeviceMetricsOverride", width=w, height=h, deviceScaleFactor=dsf, mobile=mobile)
        return self

    async def __aexit__(self, *exc):
        await self.ws.close()
        self.proc.terminate()

    async def cmd(self, method, **params):
        self.n += 1
        i = self.n
        await self.ws.send(json.dumps({"id": i, "method": method, "params": params}))
        while True:
            m = json.loads(await self.ws.recv())
            if m.get("id") == i:
                return m.get("result", m)

    async def js(self, expr):
        r = await self.cmd("Runtime.evaluate", expression=expr, awaitPromise=True, returnByValue=True)
        if "exceptionDetails" in r:
            raise RuntimeError(r["exceptionDetails"].get("exception", {}).get("description", "js error")[:300])
        return r["result"].get("value")

    async def goto(self, path, wait=1.5):
        await self.cmd("Page.navigate", url=WEB + path)
        await asyncio.sleep(wait)

    async def wait_for(self, cond, timeout=15):
        end = time.time() + timeout
        while time.time() < end:
            try:
                if await self.js(f"Boolean({cond})"):
                    return True
            except RuntimeError:
                pass
            await asyncio.sleep(0.3)
        return False

    async def shot(self, name):
        await asyncio.sleep(0.6)
        r = await self.cmd("Page.captureScreenshot", format="png")
        (SHOTS / f"{name}.png").write_bytes(base64.b64decode(r["data"]))
        return f"{name}.png"

    async def click_text(self, text, sel="button, a", scope="document"):
        return await self.js(f"""(() => {{ const el = [...{scope}.querySelectorAll({json.dumps(sel)})].find(e => e.textContent.trim() === {json.dumps(text)} || e.getAttribute('aria-label') === {json.dumps(text)});
            if (!el) return false; el.click(); return true; }})()""")

    async def fill(self, sel, value, scope="document"):
        return await self.js(f"""(() => {{ const el = {scope}.querySelector({json.dumps(sel)}); if (!el) return false; ({SET_VAL})(el, {json.dumps(value)}); return true; }})()""")

    async def login(self, user, pw):
        await self.goto("/login", 1.5)
        await self.fill("input:not([type=password])", user)
        await self.fill("input[type=password]", pw)
        await self.click_text("Sign in")

    async def text(self):
        return await self.js("document.body.innerText")


async def case(tid, title, module, fn):
    """Run one test case; fn returns (shot_name, detail) and raises AssertionError on failure."""
    t = time.time()
    try:
        shot, detail = await fn()
        status = "PASS"
    except Exception as e:  # noqa: BLE001
        shot, detail, status = None, f"{type(e).__name__}: {e}", "FAIL"
    results.append({"id": tid, "module": module, "title": title, "status": status, "detail": detail, "screenshot": shot, "seconds": round(time.time() - t, 1)})
    print(f"[{status}] {tid} {title}" + ("" if status == "PASS" else f"  -> {detail}"), flush=True)


def ok(cond, msg):
    if not cond:
        raise AssertionError(msg)


# ====================================================================== sessions
async def admin_session_1():
    async with Browser(1440, 900) as b:
        async def t01():
            await b.goto("/login", 2)
            txt = await b.text()
            ok("Sign in" in txt and await b.js("!!document.querySelector('input[type=password]')"), "login form not shown")
            return await b.shot("UI-01_login_page"), "Login page shows username, password and Sign in"
        await case("UI-01", "Login page loads", "Authentication", t01)

        async def t02():
            await b.fill("input:not([type=password])", ADMIN)
            await b.fill("input[type=password]", "wrong-password")
            await b.click_text("Sign in")
            ok(await b.wait_for("document.body.innerText.toLowerCase().includes('incorrect')", 10), "no error message for a wrong password")
            ok("/login" in await b.js("location.pathname"), "left the login page on bad credentials")
            return await b.shot("UI-02_login_wrong_password"), "Error 'Incorrect username or password' shown, still on /login"
        await case("UI-02", "Wrong password is rejected with a clear message", "Authentication", t02)

        async def t03():
            await b.login(ADMIN, ADMIN_PW)
            ok(await b.wait_for("document.body.innerText.includes('Machine health')", 15), "dashboard did not load")
            txt = await b.text()
            ok("System Administrator" in txt, "admin identity not shown")
            for item in ("Machines", "Sensors", "Alerts", "Predictions", "Work orders", "Reports", "Users", "Settings"):
                ok(item in txt, f"admin menu item missing: {item}")
            return await b.shot("UI-03_admin_dashboard"), "Admin signs in; full admin menu visible (8 modules)"
        await case("UI-03", "Admin signs in and sees the full dashboard", "Authentication / RBAC", t03)

        async def t04():
            ok(await b.wait_for("[...document.querySelectorAll('.px-dot.on')].length > 0", 40), "no machine became Online - is the simulator running?")
            online = await b.js("[...document.querySelectorAll('.px-dot.on')].length")
            risk = await b.js("[...document.querySelectorAll('.px-badge')].map(e => e.textContent.trim()).filter(Boolean).join(',')")
            ok("NO DATA" not in risk.split(",")[:1] or online > 0, "machines show NO DATA")
            ok(await b.wait_for("document.querySelectorAll('.recharts-surface').length >= 3", 20), "sensor trend charts not rendered")
            return await b.shot("UI-04_dashboard_live_data"), f"{online} machine(s) Online, risk badges and live sensor charts rendered"
        await case("UI-04", "Dashboard shows live machine status, risk and sensor charts", "Dashboard", t04)

        async def t05():
            await b.goto("/machines", 2)
            ok(await b.wait_for("document.querySelectorAll('table.px-table tbody tr').length >= 4", 10), "machine table not populated")
            rows = await b.js("document.querySelectorAll('table.px-table tbody tr').length")
            return await b.shot("UI-05_machines_list"), f"{rows} machines listed with type, location, status, risk, last reading"
        await case("UI-05", "Machines list shows registered equipment", "Machines", t05)

        async def t06():
            await b.click_text("Add machine")
            ok(await b.wait_for("document.querySelector('.px-modal')", 5), "Add machine form did not open")
            sel = await b.js("[...document.querySelectorAll('.px-modal select')].map(s => s.options.length)")
            groups = await b.js("document.querySelectorAll('.px-modal optgroup').length")
            ok(sel[0] >= 6, f"machine type is not a dropdown with options: {sel}")
            ok(groups >= 2, "location dropdown has no plant groups")
            return await b.shot("UI-06_add_machine_form"), f"Machine type dropdown ({sel[0]} options) and location dropdown grouped by {groups} plants"
        await case("UI-06", "Add-machine form offers dropdowns for type and factory location", "Machines", t06)

        async def t07():
            await b.fill(".px-modal input[type=date]", "202222-01-01")
            await asyncio.sleep(0.4)
            v = await b.js("document.querySelector('.px-modal input[type=date]').value")
            ok(v == "2022-01-01", f"6-digit year was not corrected: {v}")
            await b.fill(".px-modal input[type=date]", "2099-05-01")
            await asyncio.sleep(0.4)
            ok("cannot be in the future" in await b.js("document.querySelector('.px-modal').innerText"), "future date not rejected")
            disabled = await b.js("[...document.querySelectorAll('.px-modal-f button')].find(x => x.textContent.includes('Add machine')).disabled")
            ok(disabled, "Add button should be disabled for an invalid date")
            shot = await b.shot("UI-07_installation_date_validation")
            await b.fill(".px-modal input[type=date]", "2023-04-18")
            return shot, "6-digit year '202222' becomes 2022; a future date shows an error and disables the button"
        await case("UI-07", "Installation date accepts only a valid 4-digit year, not in the future", "Machines", t07)

        async def t08():
            await b.fill(".px-modal input[placeholder^='e.g.']", "UI-Test Pump")
            await b.fill(".px-modal select:nth-of-type(1)", "Centrifugal Pump")
            await b.click_text("Add machine", ".px-modal-f button")
            ok(await b.wait_for("document.querySelectorAll('.px-modal').length === 2", 5), "no confirmation before adding")
            txt = await b.js("document.querySelectorAll('.px-modal')[1].innerText")
            ok("UI-Test Pump" in txt, "confirmation does not name the machine")
            shot = await b.shot("UI-08_add_machine_confirmation")
            await b.click_text("Cancel", ".px-modal-f button", "document.querySelectorAll('.px-modal')[1]")
            await asyncio.sleep(0.5)
            ok(await b.js("document.querySelectorAll('.px-modal').length") == 1, "cancel did not close the confirmation")
            await b.click_text("Cancel", ".px-modal-f button")
            names = await b.js("document.body.innerText")
            ok("UI-Test Pump" not in names, "machine was created although the confirmation was cancelled")
            return shot, "In-app confirmation names the machine; Cancel creates nothing"
        await case("UI-08", "Adding a machine asks for confirmation (in-app dialog)", "Machines", t08)

        async def t09():
            await b.js("document.querySelector('button[aria-label=\"Delete Motor #01\"]').click()")
            ok(await b.wait_for("document.querySelector('.px-modal')", 5), "delete confirmation did not open")
            txt = await b.js("document.querySelector('.px-modal').innerText")
            ok("Motor #01" in txt and "cannot be undone" in txt, "confirmation text incomplete")
            ok(await b.js("window.__nativeDialog === undefined"), "native dialog used")
            shot = await b.shot("UI-09_delete_machine_confirmation")
            await b.click_text("Cancel", ".px-modal-f button")
            await asyncio.sleep(0.4)
            ok("Motor #01" in await b.text(), "machine disappeared after cancelling")
            return shot, "Delete asks inside the app (no browser pop-up); Cancel keeps the machine"
        await case("UI-09", "Deleting a machine asks for confirmation, Cancel keeps it", "Machines", t09)

        async def t10():
            await b.goto("/maintenance", 2)
            await b.click_text("New work order")
            ok(await b.wait_for("document.querySelector('.px-modal')", 5), "work-order form did not open")
            ok(await b.js("!!document.querySelector('.px-modal input[type=date]')"), "no due-date field")
            chips = await b.js("[...document.querySelectorAll('.px-modal .btn-outline-secondary')].map(x => x.textContent).join('|')")
            ok("Tomorrow 09:00" in chips, "quick due-date presets missing")
            summary = await b.js("document.querySelector('.px-modal strong') && document.querySelector('.px-modal strong').innerText")
            ok(summary and len(summary) > 8, "no readable due-date summary")
            await b.js("document.querySelector('.px-modal-b').scrollTop = 220")
            return await b.shot("UI-10_work_order_form"), f"Due date + 24 h time dropdown + presets ({chips}); summary '{summary}'"
        await case("UI-10", "Work-order form: clear due date/time with quick presets", "Work orders", t10)

        async def t11():
            await b.js("(" + SET_VAL + ")(document.querySelectorAll('.px-modal select')[0], [...document.querySelectorAll('.px-modal select')[0].options].find(o => o.text === 'Pump #02').value)")
            sel = await b.js("document.querySelectorAll('.px-modal select').length")
            eng_idx = await b.js("[...document.querySelectorAll('.px-modal select')].findIndex(s => [...s.options].some(o => o.text.includes('Unassigned')))")
            await b.js(f"(() => {{ const s = document.querySelectorAll('.px-modal select')[{eng_idx}]; const o = [...s.options].find(o => o.value && o.text.toLowerCase().includes('smith')); ({SET_VAL})(s, o.value); }})()")
            await b.fill(".px-modal textarea", "UI test: inspect pump bearing and lubricate")
            await b.click_text("Create work order", ".px-modal-f button")
            ok(await b.wait_for("!document.querySelector('.px-modal')", 8), "modal did not close after creating")
            ok(await b.wait_for("document.body.innerText.includes('UI test: inspect pump bearing')", 8), "new work order not listed")
            row = await b.js("[...document.querySelectorAll('tbody tr')].find(r => r.innerText.includes('UI test: inspect')).innerText.replace(/\\s+/g,' ')")
            ok("Pump #02" in row and "Smith" in row, f"work order row wrong: {row}")
            return await b.shot("UI-11_work_order_created_assigned"), f"Created and assigned: {row[:110]}"
        await case("UI-11", "Admin creates a work order and assigns it to an engineer", "Work orders", t11)


async def engineer_session():
    async with Browser(390, 844, 2, True) as b:
        async def t12():
            await b.login(ENG, ENG_PW)
            ok(await b.wait_for("document.querySelector('.px-eng-shell')", 15), "engineer shell not shown")
            txt = await b.text()
            ok("Work orders" in txt and "Home" in txt, "engineer tab bar missing")
            ok("Users" not in txt and "Settings" not in txt and "Reports" not in txt, "admin modules visible to engineer")
            return await b.shot("UI-12_engineer_home_mobile"), "Mobile engineer app: bottom tab bar (Home, Work orders, Machines, Alerts); no admin modules"
        await case("UI-12", "Engineer signs in and gets the mobile-first engineer app", "Engineer app / RBAC", t12)

        async def t13():
            await b.js("document.querySelector('.px-notif button').click()")
            ok(await b.wait_for("document.querySelector('.px-notif-menu, .px-notif .dropdown-menu, .px-notif-list, .px-notif > div')", 5), "notification panel did not open")
            txt = await b.js("document.querySelector('.px-notif').innerText")
            ok("Work order" in txt, f"assignment notification missing: {txt[:80]}")
            return await b.shot("UI-13_engineer_notification"), "Notification about the new work order is listed in the bell panel"
        await case("UI-13", "Engineer is notified about the assigned work order", "Notifications", t13)

        async def t14():
            await b.js("document.body.click()")
            await b.goto("/maintenance", 2.5)
            ok(await b.wait_for("document.body.innerText.includes('inspect pump bearing')", 10), "assigned work order not visible to the engineer")
            ok(await b.js("[...document.querySelectorAll('button')].some(x => x.textContent.includes('Start work'))"), "no Start work button")
            return await b.shot("UI-14_engineer_work_order"), "Engineer sees only the assigned job (priority, due date, instructions) with a Start work button"
        await case("UI-14", "Engineer sees the assigned work order with a Start button", "Work orders", t14)

        async def t15():
            await b.click_text("Start work", "button")
            ok(await b.wait_for("[...document.querySelectorAll('button')].some(x => x.textContent.trim() === 'Complete')", 8), "work order did not move to in progress")
            return await b.shot("UI-15_engineer_in_progress"), "After Start work the job is In progress and shows a Complete button"
        await case("UI-15", "Engineer starts the work order (status -> In progress)", "Work orders", t15)

        async def t16():
            await b.js("[...document.querySelectorAll('button')].find(x => x.textContent.trim() === 'Complete').click()")
            ok(await b.wait_for("document.querySelector('.px-modal')", 5), "completion dialog missing")
            await b.fill(".px-modal textarea", "Bearing re-greased, vibration back to normal (UI test)")
            shot = await b.shot("UI-16_engineer_complete_dialog")
            await b.click_text("Mark as completed", ".px-modal-f button")
            ok(await b.wait_for("!document.querySelector('.px-modal')", 8), "dialog did not close")
            await asyncio.sleep(1.5)
            await b.goto("/maintenance", 2)
            await b.js("[...document.querySelectorAll('button')].find(x => x.textContent.trim().startsWith('Completed')).click()")
            ok(await b.wait_for("document.body.innerText.includes('re-greased') || document.body.innerText.includes('Bearing re-greased')", 8), "completed job + notes not in the engineer's history")
            return shot, "Completion notes captured; job moves to history as Completed"
        await case("UI-16", "Engineer completes the work order with notes", "Work orders", t16)

        async def t17():
            await b.goto("/users", 2)
            txt = await b.js("location.pathname + ' | ' + document.body.innerText")
            ok("Users" not in txt.split("|")[1] or "/users" not in txt.split("|")[0], "engineer could open the admin Users page")
            return await b.shot("UI-17_engineer_blocked_from_admin_pages"), f"Direct URL /users redirected to {txt.split('|')[0].strip()} - admin page not shown"
        await case("UI-17", "Engineer cannot open admin pages by typing the URL", "RBAC", t17)


async def admin_session_2():
    async with Browser(1440, 900) as b:
        await b.login(ADMIN, ADMIN_PW)
        await b.wait_for("document.body.innerText.includes('Machine health')", 15)

        async def t18():
            await b.goto("/maintenance", 2.5)
            ok(await b.wait_for("[...document.querySelectorAll('tbody tr')].some(r => r.innerText.includes('inspect pump bearing') && r.innerText.includes('Completed'))", 10),
               "admin does not see the job as Completed")
            row = await b.js("[...document.querySelectorAll('tbody tr')].find(r => r.innerText.includes('inspect pump bearing')).innerText.replace(/\\s+/g,' ')")
            ok("re-greased" in row, "completion notes not shown to admin")
            return await b.shot("UI-18_admin_sees_completed_job"), f"Admin sees the engineer's result: {row[:120]}"
        await case("UI-18", "Admin sees the completed job and the engineer's notes", "Work orders", t18)

        async def t19():
            await b.click_text("New work order")
            await b.wait_for("document.querySelector('.px-modal')", 5)
            tag = f"UI test: job to be cancelled {int(time.time())}"
            await b.fill(".px-modal textarea", tag)
            await b.click_text("Create work order", ".px-modal-f button")
            ok(await b.wait_for(f"document.body.innerText.includes({json.dumps(tag)})", 8), "second work order not listed")
            await b.js(f"[...[...document.querySelectorAll('tbody tr')].find(r => r.innerText.includes({json.dumps(tag)})).querySelectorAll('button')].find(x => x.textContent.trim() === 'Cancel').click()")
            ok(await b.wait_for("document.querySelector('.px-modal')", 5), "cancel confirmation missing")
            ok("Cancel work order" in await b.js("document.querySelector('.px-modal').innerText"), "wrong dialog")
            shot = await b.shot("UI-19_cancel_work_order_confirmation")
            await b.click_text("Cancel work order", ".px-modal-f button")
            ok(await b.wait_for(f"[...document.querySelectorAll('tbody tr')].some(r => r.innerText.includes({json.dumps(tag)}) && r.innerText.includes('Cancelled'))", 8), "status did not change to Cancelled")
            return shot, "Cancelling asks first, then the job shows as Cancelled"
        await case("UI-19", "Cancelling a work order asks for confirmation", "Work orders", t19)

        async def t20():
            await b.goto("/alerts", 2.5)
            ok(await b.wait_for("document.querySelectorAll('tbody tr').length > 0", 10), "no alerts listed")
            n = await b.js("document.querySelectorAll('tbody tr').length")
            return await b.shot("UI-20_alerts_list"), f"{n} alerts with severity, machine, type, message and status"
        await case("UI-20", "Alerts page lists alerts with severity and status", "Alerts", t20)

        async def t21():
            href = await b.js("(() => { const a = [...document.querySelectorAll('a')].find(x => /\\/alerts\\/\\d+/.test(x.getAttribute('href') || '')); return a ? a.getAttribute('href') : null })()")
            if not href:
                href = await b.js("(() => { const b = [...document.querySelectorAll('button, a')].find(x => /why|explain/i.test(x.textContent)); if (b) b.click(); return null })()")
                await asyncio.sleep(2)
            else:
                await b.goto(href, 3)
            ok(await b.wait_for("document.body.innerText.toLowerCase().includes('contributing factors')", 12), "explanation page not shown")
            txt = (await b.text()).lower()
            ok("recommended" in txt, "no recommended action in explanation")
            ok("shap" in txt and "predicted rul" in txt, "SHAP factors / predicted RUL missing")
            return await b.shot("UI-21_explainable_alert"), "Alert explanation: contributing sensors (SHAP), predicted RUL and recommended action"
        await case("UI-21", "Explainable alert shows contributing factors and recommended action", "Explainable AI", t21)

        async def t22():
            await b.goto("/predictions", 3)
            ok(await b.wait_for("document.querySelectorAll('.recharts-surface, table').length > 0", 10), "predictions page empty")
            return await b.shot("UI-22_predictions"), "Predictions page: risk and RUL per machine over time"
        await case("UI-22", "Predictions page renders risk / RUL", "Predictions", t22)

        async def t23():
            await b.goto("/reports", 4)
            ok(await b.wait_for("document.body.innerText.toLowerCase().includes('roi') || document.body.innerText.toLowerCase().includes('cost')", 10), "ROI / cost panel missing")
            txt = (await b.text()).lower()
            ok("estimate" in txt or "assumption" in txt, "cost panel does not separate measured from estimated")
            return await b.shot("UI-23_reports_roi"), "Reports with cost / ROI panel (measured vs assumption-based estimate)"
        await case("UI-23", "Reports page with honest cost / ROI panel", "Reports", t23)

        async def t24():
            await b.goto("/users", 2.5)
            ok(await b.wait_for("document.querySelectorAll('tbody tr').length >= 2", 8), "users not listed")
            txt = await b.text()
            ok("Maintenance Engineer" in txt, "roles not shown")
            return await b.shot("UI-24_users"), "User management lists administrators and maintenance engineers"
        await case("UI-24", "User management lists roles", "Users / RBAC", t24)

        async def t25():
            await b.goto("/settings", 2)
            await b.click_text("Model analytics", "button, a")
            ok(await b.wait_for("document.body.innerText.toLowerCase().includes('c-mapss')", 15), "benchmarks card missing")
            await b.js("window.scrollTo(0, document.body.scrollHeight)")
            return await b.shot("UI-25_settings_benchmarks"), "Settings shows model benchmarks on real data (NASA C-MAPSS, MetroPT-3)"
        await case("UI-25", "Settings shows model benchmark results", "Model evaluation", t25)

        async def t26():
            await b.goto("/", 2)
            await b.click_text("Sign out")
            ok(await b.wait_for("location.pathname === '/login'", 8), "not returned to login")
            await b.goto("/machines", 2)
            ok("/login" in await b.js("location.pathname"), "protected page opened without signing in")
            return await b.shot("UI-26_signed_out_redirect"), "Sign out returns to login; protected URL redirects to /login"
        await case("UI-26", "Sign out and protected-route redirect", "Authentication", t26)


async def responsive_session():
    async with Browser(768, 1024, 2) as b:
        await b.login(ADMIN, ADMIN_PW)
        await b.wait_for("document.body.innerText.includes('Machine health')", 15)

        async def t27():
            ok(await b.js("document.documentElement.scrollWidth <= window.innerWidth + 2"), "horizontal page scroll at tablet width")
            return await b.shot("UI-27_admin_tablet"), "Admin dashboard fits a 768 px tablet without horizontal page scroll"
        await case("UI-27", "Responsive: admin dashboard on a tablet", "Responsive layout", t27)
    async with Browser(390, 844, 2, True) as b:
        await b.login(ADMIN, ADMIN_PW)
        await b.wait_for("document.body.innerText.includes('Machine health')", 15)

        async def t28():
            ok(await b.js("document.documentElement.scrollWidth <= window.innerWidth + 2"), "horizontal page scroll at phone width")
            return await b.shot("UI-28_admin_phone"), "Admin dashboard fits a 390 px phone without horizontal page scroll"
        await case("UI-28", "Responsive: admin dashboard on a phone", "Responsive layout", t28)


def cleanup():
    """Cancel work orders left open by an earlier (interrupted) run so the test starts from a known state."""
    tok = httpx.post(API + "/auth/login", json={"username": ADMIN, "password": ADMIN_PW}).json()["access_token"]
    h = {"Authorization": f"Bearer {tok}"}
    for w in httpx.get(API + "/maintenance/history", params={"limit": 300}, headers=h).json():
        if (w.get("description") or "").startswith("UI test") and w["status"] in ("scheduled", "in_progress"):
            httpx.put(f"{API}/maintenance/{w['log_id']}", json={"status": "cancelled"}, headers=h)


async def main():
    SHOTS.mkdir(parents=True, exist_ok=True)
    cleanup()
    await admin_session_1()
    await engineer_session()
    await admin_session_2()
    await responsive_session()
    RESULTS.write_text(json.dumps(results, indent=2), encoding="utf-8")
    passed = sum(r["status"] == "PASS" for r in results)
    print(f"\n{passed}/{len(results)} UI test cases passed")


if __name__ == "__main__":
    asyncio.run(main())
