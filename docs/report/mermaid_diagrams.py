"""Renders the report's UML-style diagrams with Mermaid inside headless Chrome (PNG, white background).
    python docs/report/mermaid_diagrams.py            (needs internet once for the pinned mermaid script, and Google Chrome)
"""
import asyncio
import base64
import json
import subprocess
import tempfile
import time
from pathlib import Path

import httpx
import websockets

HERE = Path(__file__).resolve().parent
OUT = HERE / "img"
OUT.mkdir(exist_ok=True)
CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
PORT = 9555

THEME = {
    "theme": "base",
    "themeVariables": {
        "fontFamily": "Times New Roman, Liberation Serif, serif", "fontSize": "15px", "primaryColor": "#eaf1f8", "primaryBorderColor": "#1a1a1a",
        "primaryTextColor": "#111111", "lineColor": "#1a1a1a", "secondaryColor": "#f4f4f4", "tertiaryColor": "#ffffff", "clusterBkg": "#f6f6f6",
        "clusterBorder": "#555555", "noteBkgColor": "#fffbe6", "noteBorderColor": "#888888", "actorBkg": "#eaf1f8", "actorBorder": "#1a1a1a",
        "signalColor": "#111111", "signalTextColor": "#111111", "labelBoxBkgColor": "#eaf1f8", "edgeLabelBackground": "#ffffff",
        "classText": "#111111", "attributeBackgroundColorOdd": "#ffffff", "attributeBackgroundColorEven": "#f7f7f7",
    },
}

D = {}

D["architecture"] = ("flowchart TB", """
flowchart TB
  subgraph PRES["PRESENTATION LAYER  (React 18 + Vite, Bootstrap)"]
    direction LR
    ADM["Administrator dashboard<br/>machines, alerts, work orders,<br/>reports, users, settings"]
    ENG["Maintenance engineer app<br/>(mobile first)<br/>my work orders, machines, alerts"]
  end
  subgraph APP["APPLICATION LAYER  (FastAPI, Python)"]
    direction LR
    API["REST API<br/>JWT login + role-based access"]
    WS["WebSocket manager<br/>live readings, predictions,<br/>alerts, notifications"]
    WOS["Work-order and<br/>notification service"]
  end
  subgraph AI["INTELLIGENCE LAYER  (scikit-learn, SHAP)"]
    direction LR
    PRE["Preprocessing<br/>clean, scale, features"]
    IFO["Isolation Forest<br/>anomaly detection"]
    RFO["Random Forest<br/>(optional GRU)<br/>RUL prediction"]
    SHP["SHAP explainer"]
    RSK["Risk engine,<br/>recommendations,<br/>alert rules"]
    PRE --> IFO
    PRE --> RFO
    IFO --> SHP
    IFO --> RSK
    RFO --> RSK
    SHP --> RSK
  end
  subgraph ING["DATA INGESTION LAYER"]
    direction LR
    MQ["MQTT broker (Mosquitto)<br/>predictivex/machines/{id}/sensors/{type}"]
    RE["REST endpoint<br/>POST /ingest/readings<br/>(X-API-Key)"]
  end
  subgraph SRC["DATA SOURCE AND STORAGE"]
    direction LR
    MAC["Machines and sensors<br/>temperature, vibration, pressure,<br/>current, speed, load<br/>(or sensor simulator)"]
    DB[("Relational database<br/>MySQL / PostgreSQL / SQLite<br/>readings, predictions, alerts,<br/>work orders, users")]
  end
  MAC -->|"readings"| MQ
  MAC -->|"readings"| RE
  MQ --> PRE
  RE --> PRE
  RSK -->|"predictions, alerts"| WS
  RSK -->|"store"| DB
  API <--> DB
  WOS <--> DB
  WS -->|"live updates"| ADM
  WS -->|"live updates"| ENG
  ADM <-->|"HTTPS"| API
  ENG <-->|"HTTPS"| API
  API --> WOS
  WOS -->|"notification"| WS
""")

D["class_domain"] = ("classDiagram", """
classDiagram
  direction TB
  class User {
    +int user_id
    +str username
    +str email
    +str hashed_password
    +str role
    +bool is_active
    +datetime last_login_at
  }
  class Machine {
    +int machine_id
    +str machine_name
    +str machine_type
    +str location
    +date installation_date
    +str status
  }
  class Sensor {
    +int sensor_id
    +int machine_id
    +str sensor_type
    +str unit
    +float normal_min
    +float normal_max
    +str status
  }
  class SensorReading {
    +int reading_id
    +int sensor_id
    +datetime timestamp
    +float value
  }
  class Prediction {
    +int prediction_id
    +int machine_id
    +datetime timestamp
    +float anomaly_score
    +bool is_anomaly
    +str anomaly_severity
    +float rul_hours
    +float risk_score
    +str risk_level
    +str recommended_action
  }
  class AlertFactor {
    +int factor_id
    +int prediction_id
    +str sensor_type
    +float shap_value
    +float contribution
    +str direction
    +str description
  }
  class Alert {
    +int alert_id
    +int machine_id
    +int prediction_id
    +str alert_type
    +str severity
    +str message
    +str recommendation
    +bool acknowledged
    +int acknowledged_by
  }
  class MaintenanceLog {
    +int log_id
    +int machine_id
    +int user_id
    +int assigned_to_id
    +str action_type
    +str priority
    +str status
    +datetime scheduled_for
    +datetime started_at
    +datetime completed_at
    +str completion_notes
  }
  class Notification {
    +int notification_id
    +int user_id
    +int machine_id
    +str type
    +str message
    +bool is_read
  }
  Machine "1" --> "*" Sensor : has
  Sensor "1" --> "*" SensorReading : records
  Machine "1" --> "*" Prediction : generates
  Prediction "1" --> "*" AlertFactor : explained by
  Prediction "1" --> "*" Alert : raises
  Machine "1" --> "*" Alert : has
  Machine "1" --> "*" MaintenanceLog : needs
  User "1" --> "*" MaintenanceLog : assigned to / creates
  User "1" --> "*" Notification : receives
  User "1" --> "*" Alert : acknowledges
""")

D["class_services"] = ("classDiagram", """
classDiagram
  direction LR
  class IngestionService {
    -Queue queue
    -list buffer
    +dict stats
    +submit(reading) bool
    +flush()
    -handle(reading)
  }
  class MachinePreprocessor {
    -StreamCleaner cleaner
    -dict ranges
    +ingest(type, value, ts) Frame[]
    +history_array() ndarray
  }
  class AnalysisPipeline {
    -ModelRegistry registry
    -dict state
    +analyze(machine_id, frame, history)
    +reset_machine(machine_id)
  }
  class AnomalyDetector {
    -IsolationForest model
    -dict calibration
    +raw_scores(X) ndarray
    +from_raw(score) AnomalyResult
  }
  class RULModel {
    <<interface>>
    +predict_window(window) RULPrediction
    +predict_windows(windows) ndarray
  }
  class ForestRULModel {
    -RandomForestRegressor model
    +fit(X, y)
  }
  class GRURULModel {
    -Keras model
    +fit(W, y)
  }
  class AnomalyExplainer {
    -TreeExplainer explainer
    +explain(features, top_k) SensorFactor[]
  }
  class RiskEngine {
    +assess(anomaly, rul, z, cfg) RiskAssessment
  }
  class AlertService {
    -dict cooldown
    +quick_filter(candidates)
    +create_allowed(db, candidates)
  }
  class ConnectionManager {
    +publish(event)
    +publish_to_user(user_id, event)
  }
  IngestionService --> MachinePreprocessor : frames
  IngestionService --> AnalysisPipeline : analyze
  AnalysisPipeline --> AnomalyDetector
  AnalysisPipeline --> RULModel
  AnalysisPipeline --> AnomalyExplainer
  AnalysisPipeline --> RiskEngine
  AnalysisPipeline --> AlertService
  AnalysisPipeline --> ConnectionManager : publish
  RULModel <|.. ForestRULModel
  RULModel <|.. GRURULModel
""")

D["seq_pipeline"] = ("sequenceDiagram", """
sequenceDiagram
  autonumber
  participant S as Machine / Sensor
  participant I as Ingestion (MQTT / REST)
  participant P as Preprocessing
  participant A as Analysis pipeline
  participant M as ML models + SHAP
  participant DB as Database
  participant W as WebSocket manager
  participant U as Dashboard (browser)
  S->>I: publish reading (machine, sensor, value, time)
  I->>I: validate, queue, buffer for batch insert
  I->>W: live reading
  W-->>U: update sensor chart
  I->>P: add reading to the sampling frame
  P->>P: remove spikes, fill gaps, scale to normal range
  P->>A: completed frame + recent history
  A->>M: features and RUL window
  M-->>A: anomaly score, RUL, SHAP factors
  A->>A: risk engine, recommendation, alert rules
  A->>DB: store prediction, factors, alert
  A->>W: publish prediction and alert
  W-->>U: update risk, RUL, show alert
  U->>DB: Explain (GET /alerts/{id}/explanation)
  DB-->>U: SHAP factors + recommended action
""")

D["seq_workorder"] = ("sequenceDiagram", """
sequenceDiagram
  autonumber
  actor AD as Administrator
  participant WA as Admin web app
  participant API as FastAPI
  participant DB as Database
  participant WS as WebSocket / notification
  participant EA as Engineer app
  actor EN as Engineer
  AD->>WA: create work order (machine, task, priority, due, engineer)
  WA->>API: POST /maintenance (JWT, admin role)
  API->>API: check role, engineer exists, alert belongs to machine
  API->>DB: insert work order, acknowledge linked alert
  API->>WS: create notification for the engineer
  WS-->>EA: push notification to that engineer only
  EA-->>EN: bell badge and work-order card
  EN->>EA: Start work
  EA->>API: PUT /maintenance/{id} status = in_progress
  API->>DB: save started_at, machine status = maintenance
  EN->>EA: Complete with notes
  EA->>API: PUT /maintenance/{id} status = completed
  API->>DB: save completed_at and notes, machine = active
  API-->>EA: 200 OK, machine leaves the engineer's list
  DB-->>WA: admin sees Completed and the notes
""")

D["er_diagram"] = ("erDiagram", """
erDiagram
  USERS ||--o{ MAINTENANCE_LOGS : "creates / is assigned"
  USERS ||--o{ NOTIFICATIONS : receives
  USERS ||--o{ ALERTS : acknowledges
  MACHINES ||--o{ SENSORS : has
  SENSORS ||--o{ SENSOR_READINGS : records
  MACHINES ||--o{ PREDICTIONS : generates
  PREDICTIONS ||--o{ ALERT_FACTORS : "explained by"
  PREDICTIONS ||--o{ ALERTS : raises
  MACHINES ||--o{ ALERTS : has
  MACHINES ||--o{ MAINTENANCE_LOGS : needs
  USERS {
    int user_id PK
    string username UK
    string email UK
    string hashed_password
    string role
    bool is_active
  }
  MACHINES {
    int machine_id PK
    string machine_name UK
    string machine_type
    string location
    date installation_date
    string status
  }
  SENSORS {
    int sensor_id PK
    int machine_id FK
    string sensor_type
    string unit
    float normal_min
    float normal_max
  }
  SENSOR_READINGS {
    bigint reading_id PK
    int sensor_id FK
    datetime timestamp
    float value
  }
  PREDICTIONS {
    bigint prediction_id PK
    int machine_id FK
    float anomaly_score
    float rul_hours
    float risk_score
    string risk_level
  }
  ALERT_FACTORS {
    bigint factor_id PK
    bigint prediction_id FK
    string sensor_type
    float shap_value
    float contribution
  }
  ALERTS {
    int alert_id PK
    int machine_id FK
    bigint prediction_id FK
    string severity
    string message
    bool acknowledged
  }
  MAINTENANCE_LOGS {
    int log_id PK
    int machine_id FK
    int user_id FK
    int assigned_to_id FK
    string priority
    string status
    datetime scheduled_for
  }
  NOTIFICATIONS {
    int notification_id PK
    int user_id FK
    int machine_id FK
    string message
    bool is_read
  }
""")

D["ml_pipeline"] = ("flowchart", """
flowchart LR
  A["Sensor frame<br/>6 sensors, one sampling window"] --> B["Cleaning<br/>spike filter, forward fill"]
  B --> C["Scaling<br/>to the sensor's normal range"]
  C --> D["Rolling features (24)<br/>mean, std, slope, deviation"]
  C --> E["Window features (30)<br/>last 30 frames"]
  D --> F["Isolation Forest<br/>anomaly score 0..1<br/>severity"]
  E --> G["Random Forest<br/>RUL in hours + confidence"]
  D --> H["SHAP TreeExplainer<br/>share of each sensor"]
  F --> I["Risk engine<br/>weighted anomaly + RUL + deviation<br/>LOW, MEDIUM, HIGH, CRITICAL"]
  G --> I
  H --> J["Recommendation rules<br/>+ alert engine<br/>(cool-down, severity)"]
  I --> J
  J --> K["Alert + explanation<br/>+ work-order suggestion"]
""")

D["deployment"] = ("flowchart", """
flowchart LR
  subgraph DEV["User device"]
    BR["Web browser<br/>administrator / engineer"]
  end
  subgraph VER["Vercel (static hosting)"]
    FE["React build (Vite)<br/>served over HTTPS"]
  end
  subgraph REN["Render (Docker web service)"]
    BE["FastAPI + trained models<br/>REST + WebSocket"]
    PG[("PostgreSQL<br/>managed database")]
    BE <--> PG
  end
  subgraph PLANT["Plant / demo PC"]
    SM["Sensor simulator<br/>or real sensors"]
  end
  BR <-->|"loads app"| FE
  BR <-->|"REST + WebSocket (HTTPS)"| BE
  SM -->|"POST /ingest/readings (X-API-Key)"| BE
""")

D["wo_states"] = ("stateDiagram", """
stateDiagram-v2
  direction LR
  [*] --> ToDo : admin creates work order
  ToDo --> InProgress : engineer starts work
  InProgress --> Completed : engineer completes with notes
  ToDo --> Cancelled : admin cancels
  InProgress --> Cancelled : admin cancels
  Completed --> [*]
  Cancelled --> [*]
  ToDo : To do (scheduled)
  InProgress : In progress
""")


for _f in (HERE / "mmd").glob("*.mmd"):  # files in mmd/ override the inline definitions above
    D[_f.stem] = (_f.stem, _f.read_text(encoding="utf-8"))


def html_for(code: str) -> str:
    cfg = json.dumps({**THEME, "startOnLoad": False, "securityLevel": "loose", "flowchart": {"htmlLabels": True, "curve": "basis", "nodeSpacing": 28, "rankSpacing": 38},
                      "sequence": {"actorMargin": 24, "width": 150, "messageMargin": 30, "mirrorActors": False, "useMaxWidth": False, "wrap": True, "messageFontSize": 15, "noteFontSize": 15, "actorFontSize": 15},
                      "class": {"useMaxWidth": False}, "er": {"useMaxWidth": False, "layoutDirection": "TB", "minEntityWidth": 120}})
    return f"""<!doctype html><html><head><meta charset="utf-8"><style>body{{margin:0;background:#fff;padding:16px;font-family:'Times New Roman',serif}} .actor-line{{stroke:#9a9a9a!important;stroke-width:1px!important}} .messageText,.noteText{{paint-order:stroke;stroke:#fff;stroke-width:5px;stroke-linejoin:round}}</style>
<script src="https://cdn.jsdelivr.net/npm/mermaid@10.9.1/dist/mermaid.min.js"></script></head>
<body><div id="out"></div>
<script>mermaid.initialize({cfg});
mermaid.render('g', {json.dumps(code)}).then(r => {{ document.getElementById('out').innerHTML = r.svg; window.__done = true; }}).catch(e => {{ window.__done = 'ERR ' + e.message; }});</script></body></html>"""


async def main(only=None):
    prof = tempfile.mkdtemp(prefix="px_mm_")
    proc = subprocess.Popen([CHROME, "--headless=new", f"--remote-debugging-port={PORT}", f"--user-data-dir={prof}", "--no-first-run",
                             "--disable-gpu", "--hide-scrollbars", "--allow-file-access-from-files", "about:blank"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        targets = None
        for _ in range(60):
            try:
                targets = httpx.get(f"http://localhost:{PORT}/json").json()
                break
            except Exception:  # noqa: BLE001
                time.sleep(0.5)
        page = next(t for t in targets if t["type"] == "page")
        async with websockets.connect(page["webSocketDebuggerUrl"], max_size=128 * 1024 * 1024) as ws:
            n = 0

            async def cmd(method, **params):
                nonlocal n
                n += 1
                i = n
                await ws.send(json.dumps({"id": i, "method": method, "params": params}))
                while True:
                    m = json.loads(await ws.recv())
                    if m.get("id") == i:
                        return m.get("result", m)
            await cmd("Page.enable")
            await cmd("Runtime.enable")
            for name, (_, code) in D.items():
                if only and name not in only:
                    continue
                f = HERE / "img" / f"{name}.html"
                f.write_text(html_for(code.strip()), encoding="utf-8")
                await cmd("Emulation.setDeviceMetricsOverride", width=1600, height=1200, deviceScaleFactor=3, mobile=False)
                await cmd("Page.navigate", url=f.as_uri())
                for _ in range(80):
                    await asyncio.sleep(0.4)
                    r = await cmd("Runtime.evaluate", expression="window.__done", returnByValue=True)
                    if r["result"].get("value"):
                        break
                v = r["result"].get("value")
                if v is not True:
                    print("FAILED", name, v)
                    continue
                r = await cmd("Runtime.evaluate", expression="(() => { const s = document.querySelector('svg'); const b = s.getBoundingClientRect(); return [b.x, b.y, b.width, b.height]; })()", returnByValue=True)
                x, y, w, h = r["result"]["value"]
                await cmd("Emulation.setDeviceMetricsOverride", width=int(w) + 40, height=int(h) + 40, deviceScaleFactor=3, mobile=False)
                await asyncio.sleep(0.5)
                r = await cmd("Page.captureScreenshot", format="png", clip={"x": max(x - 8, 0), "y": max(y - 8, 0), "width": w + 16, "height": h + 16, "scale": 1})
                (OUT / f"{name}.png").write_bytes(base64.b64decode(r["data"]))
                f.unlink()
                print("saved", name, int(w), "x", int(h))
    finally:
        proc.terminate()


if __name__ == "__main__":
    import sys
    asyncio.run(main(set(sys.argv[1:]) or None))
