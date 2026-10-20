"""Extracts real source snippets (so the report always matches the code) into docs/report/snippets.json."""
import ast
import json
import re
import textwrap
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = Path(__file__).resolve().parent / "snippets.json"


def src(path):
    return (ROOT / path).read_text(encoding="utf-8").replace("\r\n", "\n")


def py(path, *names, max_lines=None, drop_docstring=False):
    text = src(path)
    tree = ast.parse(text)
    lines = text.split("\n")
    parts = []
    for name in names:
        node = tree
        for piece in name.split("."):
            node = next(n for n in ast.walk(node) if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)) and n.name == piece)
        start = (node.decorator_list[0].lineno if node.decorator_list else node.lineno) - 1
        chunk = textwrap.dedent("\n".join(lines[start:node.end_lineno]))
        if drop_docstring:
            chunk = re.sub(r'^(\s*)(""".*?"""|\'\'\'.*?\'\'\')\n', "", chunk, count=1, flags=re.S | re.M) if False else chunk
        parts.append(chunk)
    out = "\n\n".join(parts)
    if max_lines:
        ls = out.split("\n")
        if len(ls) > max_lines:
            out = "\n".join(ls[:max_lines]) + "\n    ..."
    return out


def region(path, start_pat, end_pat=None, n=None, include_end=False):
    ls = src(path).split("\n")
    i = next(k for k, l in enumerate(ls) if re.search(start_pat, l))
    if n:
        return "\n".join(ls[i:i + n])
    j = next(k for k in range(i + 1, len(ls)) if re.search(end_pat, ls[k]))
    return "\n".join(ls[i:j + (1 if include_end else 0)])


S = {}

# ---- Chapter 5: key functions
S["ingest"] = py("backend/app/services/ingestion.py", "IngestionService.submit", "IngestionService.flush")
S["ingest"] = S["ingest"].replace("    def ", "def ")
S["anomaly_fit"] = py("ml/anomaly_detection/model.py", "AnomalyDetector.fit")
S["anomaly_infer"] = py("ml/anomaly_detection/model.py", "AnomalyDetector.from_raw")
S["risk"] = py("backend/app/services/risk.py", "assess")
S["shap"] = py("ml/explainability/shap_explainer.py", "AnomalyExplainer.explain")
S["rbac"] = py("backend/app/api/deps.py", "get_current_user", "require_admin", "engineer_machine_ids", "check_machine_access")
S["analyze"] = region("backend/app/services/pipeline.py", r"# 1\) anomaly detection", r"# 3\) risk")
S["analyze"] = textwrap.dedent(S["analyze"])
S["wo_update"] = py("backend/app/api/maintenance.py", "update_work_order")

# ---- Appendix
S["db_engine"] = py("backend/app/database.py", "_make_engine", "get_db")
S["settings_db"] = region("backend/app/config.py", r"def _finalise", r"def cors_origin_list")
S["settings_db"] = textwrap.dedent(S["settings_db"])
S["env"] = "\n".join(l for l in src(".env.example").split("\n") if l.strip() and not l.startswith("#"))
S["user_model"] = py("backend/app/models/user.py", "UserRole", "User")
S["hash"] = py("backend/app/security.py", "hash_password", "verify_password")
S["register"] = py("backend/app/api/users.py", "create_user")
S["login"] = py("backend/app/api/auth.py", "_authenticate", "login")
S["jwt"] = py("backend/app/security.py", "create_access_token", "decode_token")
S["create_machine"] = py("backend/app/api/machines.py", "create_machine")
S["create_wo"] = py("backend/app/api/maintenance.py", "create_work_order")
S["read_list"] = py("backend/app/api/machines.py", "list_machines")
S["read_readings"] = py("backend/app/api/readings.py", "ingest_readings")
S["delete"] = py("backend/app/api/machines.py", "delete_machine")
S["routes"] = region("backend/app/main.py", r"^for r in \(auth.router", None, n=3)
S["main"] = "\n".join(src("backend/app/main.py").split("\n")[27:62]) if False else py("backend/app/main.py", "lifespan")
S["react_login"] = "\n".join(src("frontend/src/pages/Login.jsx").split("\n")[:24]) + "\n  // ... JSX form: username, password, error alert, Sign in button\n}"
S["api_client"] = py_js = region("frontend/src/services/api.js", r"export async function api", r"^export async function downloadCsv")
S["dash"] = "\n".join(src("frontend/src/pages/Dashboard.jsx").split("\n")[13:36])
S["live_ws"] = "\n".join(src("frontend/src/hooks/useLive.jsx").split("\n")[80:98])
S["mqtt_parse"] = None
try:
    S["mqtt_parse"] = py("backend/app/mqtt/client.py", "parse_message") if "parse_message" in src("backend/app/mqtt/client.py") else None
except StopIteration:
    S["mqtt_parse"] = None
S["compose_head"] = "\n".join(src("docker-compose.yml").split("\n")[20:64])
S["dockerfile"] = "\n".join(src("backend/Dockerfile").split("\n")[:40])

tree = """predictivex/
|-- backend/
|   |-- app/
|   |   |-- api/            auth, users, machines, sensors, readings, predictions,
|   |   |                   alerts, maintenance (work orders), notifications,
|   |   |                   dashboard, reports, admin, deps (JWT + roles)
|   |   |-- models/         SQLAlchemy tables: user, machine, sensor, prediction,
|   |   |                   alert, maintenance, notification, app_setting
|   |   |-- schemas/        Pydantic request/response models
|   |   |-- services/       ingestion, pipeline, risk, recommendation, alerts,
|   |   |                   summary, sensor_cache, live_state, config_store
|   |   |-- ml/             model registry (loads trained models at start-up)
|   |   |-- mqtt/           MQTT consumer
|   |   |-- websocket/      WebSocket connection manager
|   |   |-- config.py  database.py  security.py  seed.py  migrate.py  main.py
|   |-- simulator/          sensor simulator (MQTT or REST), replay of MetroPT-3
|   |-- tests/              pytest suite, live role/security and performance scripts
|   |-- Dockerfile  requirements.txt  pytest.ini
|-- ml/
|   |-- data_generation/    synthetic run-to-failure generator
|   |-- preprocessing/      cleaning, scaling, feature extraction
|   |-- anomaly_detection/  Isolation Forest + calibration
|   |-- rul_prediction/     Random Forest and GRU RUL models
|   |-- explainability/     SHAP explainer
|   |-- evaluation/  training/   metrics and training scripts
|-- database/migrations/    Alembic migrations 0001 - 0003
|-- frontend/
|   |-- src/
|   |   |-- components/     layouts, notification bell, work-order modal, confirm dialog
|   |   |-- pages/          dashboard, machines, sensors, alerts, predictions,
|   |   |   |-- engineer/   work orders, reports, users, settings, engineer pages
|   |   |-- hooks/          useApi, useLive (WebSocket), useMachineData
|   |   |-- services/       api client, auth, formatting helpers
|   |   |-- tests/          Vitest unit tests
|   |-- package.json  vite.config.js  vercel.json
|-- docker/                 Mosquitto configuration, backend entrypoint
|-- docs/testing/           test report, UI end-to-end tests, screenshots
|-- docker-compose.yml  render.yaml  README.md  .env.example"""
S["tree"] = tree

install = """# 1. Backend (Python 3.12)
python -m venv .venv
.venv\\Scripts\\activate                  # Linux / macOS: source .venv/bin/activate
pip install -r backend/requirements.txt
pip install -r backend/requirements-ml.txt   # optional: TensorFlow/Keras GRU model

# 2. Train the models once (about 1-2 minutes)
python -m ml.training.train_anomaly_model
python -m ml.training.train_rul_model

# 3. Run the backend (applies the database migrations on start-up)
cd backend
python -m uvicorn app.main:app --port 8000

# 4. Frontend (Node.js 18 or later)
cd frontend
npm install
npm run dev                              # http://localhost:5173

# 5. Whole stack with Docker (MySQL, Mosquitto, API, dashboard, simulator)
docker compose --profile demo up -d --build   # http://localhost:8080"""
S["install"] = install

S["rest_login_req"] = """POST /auth/login
Content-Type: application/json

{ "username": "admin", "password": "********" }"""
S["rest_login_res"] = """200 OK
{
  "access_token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "token_type": "bearer",
  "expires_in": 28800,
  "user": { "user_id": 1, "username": "admin", "role": "admin",
            "full_name": "System Administrator" }
}"""
S["rest_ingest_req"] = """POST /ingest/readings
X-API-Key: <device key>
Content-Type: application/json

[ { "machine_id": 1, "sensor_type": "vibration", "value": 0.31,
    "timestamp": "2026-10-15T17:21:52.395Z" },
  { "machine_id": 1, "sensor_type": "temperature", "value": 61.4,
    "timestamp": "2026-10-15T17:21:52.395Z" } ]"""
S["rest_ingest_res"] = """200 OK
{ "accepted": 2, "rejected": 0 }"""
S["rest_expl_req"] = """GET /alerts/54/explanation
Authorization: Bearer <JWT>"""
S["rest_expl_res"] = """200 OK
{
  "prediction": {
    "risk_level": "CRITICAL", "risk_score": 0.93, "rul_hours": 7.2,
    "anomaly_severity": "CRITICAL",
    "recommended_action": "Immediate maintenance recommended: Inspect pressure
       regulation and the pump system ... Consider stopping the machine
       before the predicted failure (~7 h).",
    "factors": [
      { "sensor_type": "pressure", "feature_name": "pressure_roll_std",
        "contribution": 0.45, "observed_value": 0.0, "direction": "unstable",
        "description": "Pressure is unstable / fluctuating, now 0.00 bar
                        (normal 2.5-4.5 bar)" },
      { "sensor_type": "vibration", "contribution": 0.27, "observed_value": 0.56,
        "description": "Vibration is unstable / fluctuating, now 0.56 mm/s
                        (normal 0.1-0.5 mm/s)" } ]
  }
}"""
S["rest_wo_req"] = """POST /maintenance
Authorization: Bearer <admin JWT>

{ "machine_id": 2, "action_type": "inspection", "priority": "HIGH",
  "scheduled_for": "2026-10-16T09:00:00Z", "assigned_to_id": 2,
  "description": "Inspect pump bearing and lubricate", "alert_id": 54 }"""
S["rest_wo_res"] = """201 Created
{ "log_id": 29, "machine_name": "Pump #02", "status": "scheduled",
  "priority": "HIGH", "assigned_to_name": "John Smith",
  "scheduled_for": "2026-10-16T09:00:00Z" }"""



from wrapcode import wrap_code

OUT.with_name("snippets_raw.json").write_text(json.dumps(S, indent=1), encoding="utf-8")

for _k, _v in list(S.items()):
    if isinstance(_v, str):
        S[_k] = wrap_code(_v, 88, _k)

OUT.write_text(json.dumps(S, indent=1), encoding="utf-8")
for k, v in S.items():
    print(f"{k:16}", "None" if v is None else f"{len(v.splitlines())} lines")
