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
| Models | Really trained (scikit-learn, optional Keras GRU) and really evaluated — but on **synthetic run-to-failure data** produced by the same generator as the simulator. The metrics in the table below measure held-out *simulated* machines and are **not evidence of accuracy on real equipment**. See [docs/MODELS.md](docs/MODELS.md). |
| Public / real-data benchmarks | **Run and reported** (see [Independent benchmarks](#independent-benchmarks-public-and-real-data)): the RUL method on NASA C-MAPSS (FD001–FD004) and anomaly detection on real MetroPT-3 compressor data against its documented failures. These use separate models; the live pipeline's default models are still the simulation-trained ones. |
| Real data in the live pipeline | `simulator.replay` publishes recorded MetroPT-3 readings over MQTT exactly like a device (`docker compose --profile replay up replay`). Its live risk/RUL scores come from the default (simulation-trained) models, so treat them as an ingestion demo, not as validated predictions. |
| Cost / ROI | Reports → *Downtime & cost impact* separates **measured** figures (alert-to-action times, warning lead time) from a **money estimate computed from assumptions you enter**. It is not a measured saving; nothing in this repository measures the 15–40 % downtime figures quoted for the industry. Only a pilot on a real plant can. |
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
| **System Administrator** | everything: users, machines, sensors (normal ranges), thresholds, simulator control, model analytics, reports incl. cost/ROI, and **work orders** (create, prioritise, set a due date, assign / reassign an engineer, optionally straight from an alert) |
| **Maintenance Engineer** | a separate mobile-first app: **Home** (today's work, machines they are on, open alerts), **Work orders** (start, then complete with notes), **Machines**, **Alerts** (acknowledge). They see only machines, alerts and jobs from work orders assigned to them, get a live notification when one is assigned, and cannot create work orders. Completing a job ends their access to that machine; the job stays in their history |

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

### Independent benchmarks (public and real data)

Reproduce inside Docker (the datasets go in `data/raw/`, git-ignored): C-MAPSS from the NASA Prognostics Data Repository,
MetroPT-3 from the UCI repository (CC BY 4.0).

```bash
python -m ml.training.train_rul_cmapss --subset FD001            # also FD002, FD003, FD004
python -m ml.training.train_anomaly_metropt3
```

**NASA C-MAPSS (RUL, official test engines; lower is better).** Same windowed-feature random forest as the live pipeline.
"Capped truth" limits the reference RUL to 125 cycles (lenient); the uncapped column is how most papers report it.

| Subset | RMSE (uncapped truth) | RMSE (capped truth) | MAE (uncapped truth) | NASA score |
|---|---|---|---|---|
| FD001 (1 condition) | 13.66 | 12.40 | 10.67 | 265 |
| FD002 (6 conditions) | 29.95 | 17.54 | 21.05 | 13 394 |
| FD003 (1 condition) | 14.95 | 13.28 | 11.10 | 409 |
| FD004 (6 conditions) | 30.52 | 19.03 | 22.84 | 8 993 |

The six-condition subsets (FD002/FD004) are clearly worse: the method does not normalise sensors per operating condition,
which is the standard fix and has not been added here.

**MetroPT-3 (real metro-train compressor, anomaly detection).** Trained only on data before the first documented failure;
alarm threshold taken from the training data; 4 documented air-leak failures (company reports, as published with the dataset)
used as labels; 12 h around each failure excluded from scoring; an alarm needs 3 consecutive flagged 10-minute windows.

| Model | ROC-AUC | Precision | Recall | F1 | Failures detected | False alarms / day |
|---|---|---|---|---|---|---|
| Isolation Forest | 0.975 | 0.373 | 0.796 | 0.508 | 4 / 4 | 0.09 |
| Baseline: control chart (max abs z-score) | 0.791 | 0.005 | 0.032 | 0.009 | 2 / 4 | 0.91 |

What this does **not** show: the Isolation Forest raised its first alarm 10–40 minutes **after** each documented failure
began, so this result demonstrates fast detection of a real fault, not early warning. Precision is modest: 670 windows
labelled healthy were flagged against 398 correctly flagged failure windows (102 missed). Some of those may be real abnormal
behaviour that the four documented periods do not label, but that was not checked. Only four failure events exist, so the
event-level numbers carry wide uncertainty. No remaining-useful-life result on real equipment has been produced.

## Tests

```bash
cd backend && python -m pytest -q        # 65 tests; needs trained models for the ML/pipeline/e2e ones
cd frontend && npm test                  # 22 Vitest unit tests
python backend/tests/e2e_roles.py        # 56 live role/security checks against the running stack
python backend/tests/perf_check.py       # latency / concurrency / throughput against the running stack
python docs/testing/ui_e2e.py            # 28 browser UI cases with screenshots (needs Chrome)
```

The full test report with all cases, results and screenshots is in `docs/testing/PredictiveX_Test_Report.docx`.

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

## Deploying: dashboard on Vercel, backend on Render

The dashboard is a static build (Vercel). The backend is a long-running server with a WebSocket, an MQTT listener and in-memory
state, so it needs a container host (Render) and must run as a **single instance**. `render.yaml` describes the Render side
(Postgres, a private MQTT broker, the API, and a demo simulator); `frontend/vercel.json` the Vercel side.

1. **Push the project to GitHub** (`.env`, data, trained models and the database are git-ignored).
2. **Render** -> New -> *Blueprint* -> select the repository. It asks for: `BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_PASSWORD`
   (**at least 8 characters**), `SIM_API_PASSWORD` (the same password), and `CORS_ORIGINS` (use `http://localhost:5173` for now).
   The first build takes a few minutes: it trains the models into the image, so the API then starts in seconds.
   Note the API address, e.g. `https://predictivex-api.onrender.com`.
3. **Vercel** -> Add New -> Project -> the same repository, **Root Directory `frontend`**, and the environment variable
   `VITE_API_URL` = the Render API address (no trailing slash). Deploy and note the Vercel address.
4. **Back on Render**: set `CORS_ORIGINS` on `predictivex-api` to the Vercel address (comma-separate several) and let it redeploy.
5. Open the Vercel address and sign in as `admin`; create engineers under *Users*. The admin password only takes effect when the
   admin is first created, so change it later in the app, not in the Render settings.

Getting data into the hosted app: a new deployment shows its machines as **Offline / NO DATA** until something sends readings.
Without a broker, run the simulator from your own computer in REST mode (it posts to `/ingest/readings`):

```bash
cd backend
set INGEST_API_KEY=<the INGEST_API_KEY value from the API's Render environment>      # PowerShell: $env:INGEST_API_KEY="..."
python -m simulator.run --transport rest --api-url https://<your-api>.onrender.com --username admin --password <admin password> --scenario demo
```

Use `--interval 10` (and set `FRAME_SECONDS=10` on the API) for long runs: it cuts database growth five-fold. Your computer's clock
must be accurate (readings stamped more than 5 minutes in the future are rejected). In REST mode a machine does not "recover"
when its work order is completed, because that feedback travels over MQTT.

Notes
- The MQTT broker is on Render's private network, so it is not reachable from the internet. Real devices should call
  `POST <api>/ingest/readings` with the header `X-API-Key: <INGEST_API_KEY>` (the generated value is in the API's Render environment).
  Delete the `predictivex-simulator` service once real devices send data, and set `SEED_DEMO_MACHINES=false`.
- To keep the database small the blueprint samples every 10 s and keeps readings for 1 day (`FRAME_SECONDS`,
  `READING_RETENTION_DAYS`); the demo therefore evolves more slowly than the local Docker demo.
- **Tested locally:** the image on PostgreSQL (migrations, the 55-check end-to-end suite), the simulator started the way Render
  starts it, CORS with a Vercel-style origin, and the frontend build with a remote API address.
  **Not tested:** an actual Render or Vercel deployment. If `predictivex-simulator` cannot reach the API, set its `SIM_API_URL`
  to the public API address. Check Render's current plan names and prices; the free plans are too small, or do not exist, for these services.

## Security notes

JWT auth with bcrypt-hashed passwords, role checks on every write endpoint, pydantic validation on all input,
configurable CORS, login throttling, secrets only via environment (`.env` is git-ignored, no defaults for passwords),
WebSocket authenticated by first message (token never in the URL). Before exposing publicly: use TLS (reverse proxy),
set MQTT credentials, restrict `CORS_ORIGINS`, and rotate the generated secrets.
