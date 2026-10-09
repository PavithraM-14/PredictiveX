# PredictiveX — AI-Driven Predictive Maintenance

A working full-stack predictive-maintenance platform: sensor readings arrive over **MQTT** (or REST), are
cleaned and turned into features, scored by an **Isolation-Forest anomaly model** and a **RUL model**
(random forest baseline, optional **GRU**), explained with **SHAP**, fused into a **risk score** with rule-based
**maintenance recommendations**, turned into **alerts**, stored in **MySQL**, and pushed live to a
**React** dashboard over a **WebSocket**.

```
Sensor simulator / real IoT ──MQTT──▶ FastAPI consumer ──▶ ingestion queue ──▶ batched DB writes
   (or POST /ingest/readings)                                   │
                                                                ▼
                                   frame assembly + cleaning + features   (ml/preprocessing)
                                                                │
                              ┌─────────────────────────────────┼──────────────────────────┐
                              ▼                                 ▼                          ▼
                    Isolation Forest (anomaly)        RUL model (RF / GRU)          SHAP explainer
                              └───────────────▶ Risk engine ◀───┘                          │
                                                   │  └─▶ recommendation rules ◀───────────┘
                                                   ▼
                              predictions + factors + alerts ──▶ MySQL ──▶ REST API ──▶ React
                                                   └────────────▶ WebSocket (live) ──────┘
```

Nothing shown in the UI is hardcoded: machines, sensors, risk, RUL, contributing factors, alerts and
recommendations all come from the database or from model inference.

## What is real and what is simulated — please read

| Part | Status |
|---|---|
| Sensor data | **Simulated** by `backend/simulator` (demo only). It publishes over MQTT exactly like a device would, so real sensors can replace it with **no change** to the backend, models or dashboard (see [Real IoT devices](#real-iot-devices)). |
| Models | Really trained (scikit-learn, optional Keras GRU) and really evaluated — but on **synthetic run-to-failure data** produced by the same generator as the simulator. The metrics measure held-out *simulated* machines and are **not evidence of accuracy on real equipment**. See [docs/MODELS.md](docs/MODELS.md). |
| Public dataset | A NASA C-MAPSS benchmark script is included (`ml/training/train_rul_cmapss.py`) but the dataset has **not** been downloaded/run in this repository yet. |
| Time scale | The demo compresses time: 1 frame (2 s wall-clock) = 0.5 h of machine operation (`FRAME_SECONDS`, `HOURS_PER_FRAME`). RUL is reported in operating hours. |
| MySQL | Used by `docker-compose`. Development/tests here ran on SQLite through the same SQLAlchemy models; the migration was rendered for MySQL offline (`alembic upgrade head --sql`) but not executed against a live MySQL server in the author's environment. |

## Quick start with Docker (MySQL + Mosquitto + API + dashboard + demo simulator)

```bash
cp .env.example .env          # then edit: choose real values for every secret
docker compose --profile demo up --build
```

* Dashboard: http://localhost:8080 — sign in with `BOOTSTRAP_ADMIN_USERNAME` / `BOOTSTRAP_ADMIN_PASSWORD` from `.env`
* API + Swagger: http://localhost:8000/docs
* First start trains the models once (≈1–2 min, stored in the `models` volume).
* Without `--profile demo` the simulator is not started (use this with real devices).
* Put URL-unsafe characters in `MYSQL_PASSWORD` only if you also URL-encode them in `DATABASE_URL`.
* GRU support in the image: `WITH_TF=1 docker compose build backend` and `RUL_BACKEND=gru`.

## Local development (no Docker)

Requirements: Python 3.11+ (tested 3.12), Node 20+. MySQL and Mosquitto are **not** required locally:
SQLite is the default and a pure-Python MQTT broker is provided.

```bash
python -m venv .venv && . .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r backend/requirements-dev.txt
# optional, for the GRU model:  pip install -r backend/requirements-ml.txt

cp .env.example .env    # for local runs delete the DATABASE_URL line (defaults to SQLite) and set:
                        #   MQTT_HOST=127.0.0.1, SIM_API_URL=http://127.0.0.1:8000, SEED_DEMO_MACHINES=true
                        # and choose BOOTSTRAP_ADMIN_* / JWT_SECRET / INGEST_API_KEY yourself

# 1) train the models (≈1 min; writes models/*.pkl and models/metrics.json)
python -m ml.training.train_anomaly_model
python -m ml.training.train_rul_model            # add --gru for the Keras GRU (needs tensorflow)

# 2) start everything (four terminals)
cd backend
python -m simulator.dev_broker                    # MQTT broker on :1883 (or use Mosquitto)
python -m uvicorn app.main:app --port 8000        # API; applies migrations, creates admin + demo machines
python -m simulator.run --scenario demo           # simulator: all normal, Pump #01 degrades after 60 s
cd ../frontend && npm install && npm run dev      # http://localhost:5173
```

Useful simulator options: `--machines N`, `--interval 2`, `--sensors temperature,vibration`, `--mode degradation`,
`--life-frames 150`, `--demo-delay 30`, `--dropout 0.01`, `--glitch 0.004`. Modes can also be switched at runtime
from **Settings → Simulator** (admin) — that sends an MQTT control message and only affects the simulator.

## The demo, step by step

1. Start MySQL/Mosquitto/API/React/simulator (above). 2. Simulator sends normal readings → dashboard shows live values,
machines **LOW** risk with RUL at the healthy horizon. 3. After the delay Pump #01 enters degradation
(temperature/vibration/pressure drift). 4. The anomaly model flags it, risk rises, predicted RUL falls.
5. SHAP ranks the contributing sensors; the rule layer produces a recommendation. 6. An **alert** appears (toast + list)
with no page refresh. 7. Open **Alerts → Explain**: risk level, predicted RUL, contribution bars, recommended action.
8. **Acknowledge** it, then **Schedule maintenance** (stored in `maintenance_logs`, linked to the prediction).
9. **Reports** shows the alert and maintenance history; export CSV. 10. Mark the maintenance *Completed*: the machine
returns to service, pipeline state is reset (and the demo simulator is told the machine was repaired).

## Real IoT devices

Publish (QoS 1) to `predictivex/machines/{machine_id}/sensors/{sensor_type}` with the payload

```json
{"machine_id": 1, "sensor_type": "vibration", "value": 0.82, "timestamp": "2026-09-18T12:30:00Z"}
```

`sensor_type` ∈ temperature, vibration, pressure, current, speed, load; the machine and sensor must exist
(Machines / Sensors pages) — unknown ones are rejected and counted in `/health`. Set `MQTT_USERNAME/PASSWORD`
for the broker. Alternatively `POST /ingest/readings` with header `X-API-Key: $INGEST_API_KEY` and a JSON array of the
same objects. Configure each sensor's **normal range** from the machine specification: readings are scaled to it, and
`FRAME_SECONDS` / `HOURS_PER_FRAME` should reflect your sampling (e.g. `1800` / `0.5`). Models trained on simulated
data should be **retrained/validated on real run-to-failure or labelled data** before trusting their output.

## Roles

| Role | Access |
|---|---|
| **System Administrator** | everything: users, machines, sensors (normal ranges), thresholds, simulator control, model analytics |
| **Maintenance Engineer** | dashboard, machines & sensors (read), readings, alerts (acknowledge), predictions/RUL, explanations, maintenance actions, reports |

## API

Interactive docs at `/docs`. Main endpoints: `POST /auth/login`, `GET|POST /machines`, `GET|PUT|DELETE /machines/{id}`,
`GET /machines/{id}/sensors|readings|prediction|rul|alerts|explanation`, `POST /sensors`, `POST /maintenance`,
`GET /maintenance/history`, `GET /alerts`, `POST /alerts/{id}/acknowledge`, `GET /reports`, `GET /reports/export`,
`GET /dashboard/summary`, `GET /models/metrics` (admin), `GET|PUT /settings/runtime` (admin), `WS /ws`
(send `{"type":"auth","token":"<JWT>"}` first).

## Models, data and measured results

Full description in **[docs/MODELS.md](docs/MODELS.md)**. Results from `models/metrics.json` (seed 42, held-out *simulated* test
machines; regenerate by retraining):

| Model | Metric | Value |
|---|---|---|
| Isolation Forest (anomaly) | precision / recall / F1 | 0.815 / 0.993 / 0.896 |
| | confusion matrix (TN FP FN TP) | 20922 · 1965 · 59 · 8683 |
| | false alarms on healthy frames | 1.4 % |
| RUL random forest (default) | MAE / RMSE | 11.9 / 20.9 frames = 6.0 / 10.5 h |
| RUL GRU (optional) | MAE / RMSE | 10.4 / 21.3 frames |
| Baseline "always predict the cap" | MAE / RMSE | 43.4 frames / — |

## Tests

```bash
cd backend && python -m pytest -q        # 37 tests; needs trained models for the ML/pipeline/e2e ones
```

Covers authentication & RBAC, machine/sensor CRUD, ingestion (REST + MQTT parsing), preprocessing, both models, SHAP,
risk engine, recommendations, alert de-duplication, maintenance logging, reports/CSV, and a full
simulator → **real MQTT broker** → API → DB → ML → alert → **WebSocket** flow. The React UI itself has no automated tests
(it was exercised manually in a browser).

## Project layout

```
backend/app      FastAPI: api/ (routers) models/ schemas/ services/ (ingestion, pipeline, risk, alerts) mqtt/ websocket/ ml/ (model registry)
backend/simulator  demo sensor simulator + dev MQTT broker
ml/              preprocessing/ anomaly_detection/ rul_prediction/ explainability/ evaluation/ training/ data_generation/
frontend/src     React (Vite, Bootstrap 5, Recharts): pages/ components/ hooks/ services/ charts/
database/        alembic.ini + migrations/
docker/          entrypoint + Mosquitto image        docker-compose.yml   .env.example
models/  data/   trained artefacts (git-ignored)     docs/                model & architecture notes
```

## Security notes

JWT auth with bcrypt-hashed passwords, role checks on every write endpoint, pydantic validation on all input,
configurable CORS, login throttling, secrets only via environment (`.env` is git-ignored, no defaults for passwords),
WebSocket authenticated by first message (token never in the URL). Before exposing publicly: use TLS (reverse proxy),
set MQTT credentials, restrict `CORS_ORIGINS`, and rotate the generated secrets.
