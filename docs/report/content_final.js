// Body of the project report, organised exactly as the department's finalised table of contents:
// Chapter 1 Introduction | 2 Existing System and Proposed System | 3 System Analysis and Design | 4 Implementation |
// 5 Results and Testing | 6 Conclusion and Future Enhancement | References / Bibliography | Appendices (Source Code)
const path = require('path');
const { AlignmentType, Table, TableRow, TableCell, WidthType, BorderStyle, Paragraph } = require('docx');
const L = require('./lib');
const { r, P, bullet, numbered, chapterHead, H2, H3, H1plain, figCaption, tabCaption, image, table, codeBox, codeCaption, afterCode } = L;

const IMG = path.join(__dirname, 'img');
const SHOT = path.join(__dirname, '..', 'testing', 'screenshots');
const f = (n) => path.join(IMG, `${n}.png`);
const shot = (n) => path.join(SHOT, `${n}.png`);

module.exports = function build(S, T) {
  const blocks = []; // { landscape, children }
  let cur = [];
  const push = (...items) => { for (const it of items.flat()) cur.push(it); };
  const flush = (landscape = false) => { if (cur.length) blocks.push({ landscape, children: cur }); cur = []; };
  const landscapeFigure = (file, id, caption, maxW = 880, maxH = 540) => { flush(false); push(image(f(file), { maxW, maxH, alt: caption }), figCaption(id, caption)); flush(true); };

  const dash = (S.dash || '').split('\n');
  S.dash = dash.slice(0, dash.findIndex((l) => l.includes('const machines')) + 1).join('\n');
  S.settings_db = S.settings_db.replace(/\n@property\s*$/, '');
  const perf = T.perf, ep = perf.endpoints;
  const worstP95 = Math.max(...Object.values(ep).map((e) => e.p95_ms));
  const ml = T.ml, an = ml.anomaly.test, rf = ml.rul_forest.test, nb = ml.rul_forest.naive_baselines_on_test;
  const mp = T.bench.anomaly_metropt3, mpi = mp.isolation_forest;
  const totals = { be: T.backend.length, fe: T.frontend.length, lv: T.live.reduce((a, s) => a + s.checks.length, 0), ui: T.ui.length, pf: 6 };
  const grand = totals.be + totals.fe + totals.lv + totals.ui + totals.pf;
  const sp = { spacing: { before: 120, line: 360, after: 120 } };

  // =================================================================== CHAPTER 1  INTRODUCTION
  push(chapterHead(1, 'INTRODUCTION'));
  push(H2('1.1', 'Project Overview'));
  push(P('Modern manufacturing plants depend on rotating and process equipment such as pumps, motors and compressors. These machines are fitted with sensors that continuously measure temperature, vibration, pressure, electric current, rotational speed and load. Although the data is available in large volumes, it is rarely turned into timely decisions: most plants still react after a breakdown has happened, or service machines on a fixed calendar whether or not they need it.'));
  push(P('PredictiveX is a full stack, AI-driven predictive maintenance platform that closes this gap. It ingests sensor readings in real time over MQTT or a REST interface, cleans and scales them, and analyses every machine at each sampling frame with two machine-learning models: an Isolation Forest that detects abnormal behaviour and a Random Forest that estimates the Remaining Useful Life (RUL) of the machine. A SHAP explainer then identifies which sensors drive each alert, a risk engine combines all evidence into a risk level (LOW, MEDIUM, HIGH or CRITICAL), and a rule-based recommender suggests what the maintenance team should do.'));
  push(P('The platform does not stop at an alert. An administrator can convert an alert into a work order, assign it to a maintenance engineer, and follow it until it is completed. The engineer uses a separate, mobile-first application that shows only the machines and jobs assigned to them, receives a live notification when a job is assigned, and completes it with notes. The result is a closed loop from sensor data to prediction, explanation, decision and action.'));
  push(P('The motivation is simple: unplanned downtime is expensive, but so is unnecessary maintenance. A system that can say “this pump is likely to fail in about seven hours because its pressure has become unstable and its vibration is rising” allows a plant to schedule a repair at a convenient time, order the right spare part and avoid both a breakdown and a needless shutdown. The project is also an application of the full stack of skills learnt in the Full Stack Development course: a relational database, a secured REST API, real-time messaging, a React front end, automated testing and cloud deployment.'));
  push(H2('1.2', 'Problem Statement'));
  push(P('Unexpected equipment failures cause major production losses, unplanned downtime and higher maintenance costs. The problem statement for this project notes that manufacturers lose an estimated 15–40% of production and pay about 30% more because of unexpected breakdowns, yet lack real-time intelligence to extract actionable insights from the massive amount of sensor data their machines generate.'));
  push(P('Traditional monitoring cannot analyse this data in real time to recognise early signs of failure. Maintenance teams also lack clear information about what is causing abnormal behaviour and how much useful life remains in the equipment. An intelligent system is therefore required that (i) detects anomalies early, (ii) predicts the Remaining Useful Life, and (iii) provides explainable alerts so that maintenance decisions can be made on time and with confidence.'));
  push(H2('1.3', 'Objectives of the Project'));
  push(P('The main objective of this project is to transform reactive maintenance into predictive, data-driven decision-making. The specific objectives are:'));
  [
    'To detect abnormal equipment behaviour at an early stage using an unsupervised anomaly detection model.',
    'To predict the Remaining Useful Life (RUL) of each machine from windows of recent sensor data.',
    'To identify the sensor parameters that contribute to each alert using explainable AI (SHAP).',
    'To generate intelligent alerts with a risk level and a recommended maintenance action.',
    'To provide real-time dashboards: a full dashboard for administrators and a mobile-friendly application for maintenance engineers.',
    'To turn alerts into assigned, trackable work orders and to support data-driven maintenance decisions through reports and a cost view.',
  ].forEach((t) => push(numbered(t)));
  push(H2('1.4', 'Scope of the Project'));
  push(P('The scope of PredictiveX covers the complete path from sensor to decision for a small or medium plant:'));
  [
    'Data acquisition from six sensor types (temperature, vibration, pressure, current, speed and load) through MQTT or an authenticated REST endpoint, with a built-in sensor simulator for demonstration.',
    'Pre-processing, anomaly detection, RUL prediction, SHAP explanation, risk scoring, recommendations and alert generation with de-duplication.',
    'Role-based web applications for the System Administrator and the Maintenance Engineer, with live updates over WebSocket.',
    'Machine, sensor and user management, work orders with priorities and due dates, notifications, historical reports, CSV export and a cost / ROI estimate.',
    'Deployment with Docker Compose on a single machine, or on cloud services (Vercel for the frontend, Render for the backend and a PostgreSQL database).',
  ].forEach((t) => push(bullet(t)));
  push(P('The project does not include hardware sensors or a physical plant pilot. The demonstration data comes from a simulator, so the accuracy reported for the models is measured on simulated machines; the same methods are additionally benchmarked on two public real-world datasets (NASA C-MAPSS and MetroPT-3) to give an independent check.'));

  // =================================================================== CHAPTER 2  EXISTING SYSTEM AND PROPOSED SYSTEM
  push(chapterHead(2, 'EXISTING SYSTEM AND PROPOSED SYSTEM'));
  push(H2('2.1', 'Existing System'));
  push(P('Most plants today rely on one or more of the following approaches:'));
  ['Reactive maintenance: the machine is repaired only after it has failed.', 'Preventive maintenance: machines are serviced on a fixed schedule irrespective of their condition.', 'Threshold-based monitoring: an alarm is raised when a single sensor crosses a fixed limit.', 'Manual analysis: engineers inspect trends and exports by hand.'].forEach((t) => push(bullet(t)));
  push(P('Research on predictive maintenance has moved beyond these approaches in three directions that this project brings together: explainable anomaly detection, Remaining Useful Life prediction, and explainable AI in general. Table 2.1 summarises the references that guided the design.'));
  push(tabCaption('2.1', 'Summary of the related work'));
  push(table([700, 3000, 2900, 2426], ['Ref.', 'Work', 'Focus', 'Relevance to PredictiveX'], [
    ['[1]', 'Choi, Kim, Kim, Kim and Kang (2022). Explainable anomaly detection framework for predictive maintenance in manufacturing systems. Applied Soft Computing.', 'Anomaly detection combined with explanations of its decisions', 'Motivates pairing the Isolation Forest with SHAP explanations for every alert.'],
    ['[2]', 'Xu, Han, Zhu, Taleb and Peng (2024). Multi-resolution LSTM-based prediction model for remaining useful life of aero-engine. IEEE Trans. Vehicular Technology.', 'Deep-learning RUL prediction on run-to-failure engine data', 'Shows the value of learning RUL from windows of sensor history; PredictiveX offers an optional GRU model.'],
    ['[3]', 'Khalifeh and AlMeqdadi (2024). Machine learning-based remaining useful life predictions and its application on predictive maintenance. REM 2024.', 'Machine-learning RUL prediction applied to maintenance', 'Supports the use of tree ensembles (Random Forest) for RUL with window features.'],
    ['[4]', 'Lundberg and Lee (2017). A unified approach to interpreting model predictions. NeurIPS.', 'SHAP: Shapley-value based feature attribution', 'The method used to rank the sensors that drive each alert.'],
    ['[5]', 'Cabello de los Cobos de Toro, Lamo and Rainer (2026). An explainable and agnostic AutoML-based framework for multi-objective predictive maintenance. Array.', 'Explainable, model-agnostic predictive maintenance framework', 'Reinforces the goal of explainable, decision-oriented predictive maintenance.'],
  ]));
  push(P('Two public datasets complement this literature. The NASA C-MAPSS turbofan dataset (Saxena et al., 2008) provides run-to-failure data for benchmarking RUL methods, and the MetroPT-3 dataset (Veloso et al., 2022) provides a year of real compressor data from a metro train with documented failures. Both are used in this project only to benchmark the methods independently of the simulator.', sp));
  push(H2('2.2', 'Limitations of the Existing System'));
  push(P('The existing approaches have clear limitations:'));
  [
    'Failures may be detected too late, because a fixed threshold is crossed only when the damage is already advanced.',
    'Maintenance may be performed unnecessarily, because schedules ignore the real condition of the machine.',
    'Large sensor data sets are difficult to analyse manually, so early warning signs are missed.',
    'There is little or no prediction of when a failure will occur, so repairs cannot be planned.',
    'Alerts rarely explain why a failure is predicted, so engineers do not know where to look.',
    'There is no link from an alert to an assigned, tracked job, and one console is used for every role.',
  ].forEach((t) => push(bullet(t)));
  push(H2('2.3', 'Proposed Solution'));
  push(P('PredictiveX continuously analyses sensor data to identify abnormal behaviour and to predict failures before they occur. It combines real-time anomaly detection, RUL prediction and Explainable AI so that maintenance teams receive actionable insight instead of simple fault notifications, and it turns an alert into a work order that is assigned to an engineer and tracked to completion. Table 2.2 compares the existing approaches with the proposed solution.'));
  push(tabCaption('2.2', 'Existing approaches compared with PredictiveX'));
  push(table([2200, 3300, 3526], ['Aspect', 'Existing approaches', 'PredictiveX'], [
    ['Detection', 'Fixed thresholds on single sensors; late and noisy', 'Isolation Forest over 24 features of all six sensors; early, calibrated to about 1% false alarms on healthy data'],
    ['Failure timing', 'Not predicted', 'Random Forest estimates RUL in hours with a confidence value'],
    ['Explanation', 'None, or a generic “high risk”', 'SHAP share per sensor, observed value versus normal range, recommended action'],
    ['Decision', 'Manual judgement', 'Risk engine: LOW / MEDIUM / HIGH / CRITICAL with RUL safety overrides'],
    ['Action', 'Phone calls, paper or spreadsheets', 'Work orders with priority and due date, assigned engineer, live notification'],
    ['Users', 'One console for everyone', 'Administrator dashboard and a separate mobile-first engineer app with role-based access'],
    ['Data', 'Periodic manual export', 'Live MQTT / REST ingestion, WebSocket updates, stored history and reports'],
  ]));
  push(H2('2.4', 'Advantages of the Proposed System'));
  [
    'Early detection: abnormal behaviour is recognised from the combined pattern of six sensors, before any single limit is crossed.',
    'Prediction: the Remaining Useful Life, with a confidence value, tells the team how much time is available to act.',
    'Explainability: every alert shows which sensors drive it, their observed values against the normal range, and a recommended action.',
    'Closed loop: an alert becomes an assigned work order, the engineer is notified, and completion returns the machine to service.',
    'Fit for people: a full administrator dashboard and a separate mobile-first engineer app, with data access limited by role.',
    'Open and portable: standard technologies (MQTT, REST, SQL, Docker), a built-in simulator and a hosted demonstration.',
  ].forEach((t) => push(bullet(t)));

  // =================================================================== CHAPTER 3  SYSTEM ANALYSIS AND DESIGN
  push(chapterHead(3, 'SYSTEM ANALYSIS AND DESIGN'));
  push(H2('3.1', 'Hardware and Software Requirements'));
  push(H3('3.1.1', 'Software Requirements'));
  push(tabCaption('3.1', 'Software requirements'));
  push(table([2600, 6426], ['Component', 'Software'], [
    ['Operating system', 'Windows 10/11, Linux or macOS (development); Linux containers (deployment)'],
    ['Backend', 'Python 3.12, FastAPI, Uvicorn, SQLAlchemy 2, Alembic, Pydantic 2, PyJWT, bcrypt, paho-mqtt'],
    ['Machine learning', 'scikit-learn (Isolation Forest, Random Forest), SHAP, NumPy, pandas, joblib; optional TensorFlow / Keras for the GRU model'],
    ['Frontend', 'Node.js 18 or later, React 18, Vite 5, React Router 6, Bootstrap 5, Recharts'],
    ['Messaging', 'Eclipse Mosquitto MQTT broker (or the built-in Python development broker)'],
    ['Database', 'MySQL 8 (Docker Compose), PostgreSQL 16 (Render), SQLite (development)'],
    ['Containers and hosting', 'Docker and Docker Compose; Vercel (frontend); Render (backend and database)'],
    ['Testing', 'pytest, Vitest, Google Chrome (browser end-to-end tests)'],
    ['Client', 'Any current web browser; a phone for the engineer application'],
  ]));
  push(H3('3.1.2', 'Hardware Requirements'));
  push(tabCaption('3.2', 'Hardware requirements'));
  push(table([2600, 6426], ['Item', 'Minimum specification'], [
    ['Development computer', 'Multi-core processor (4 cores), 8 GB RAM, 10 GB free disk space, internet access'],
    ['Server (cloud)', '1–2 vCPU and 2 GB or more RAM for the backend container (models are loaded into memory); a managed PostgreSQL instance'],
    ['Sensors / gateway', 'Any device able to publish MQTT messages or send an HTTPS POST (for example a microcontroller or an industrial gateway)'],
    ['Network', 'Reachable MQTT broker (port 1883) or HTTPS access to the API'],
    ['Engineer device', 'Smartphone or tablet with a current browser'],
  ]));
  push(H3('3.1.3', 'Functional Requirements'));
  push(tabCaption('3.3', 'Functional requirements'));
  push(table([700, 2400, 5926], ['ID', 'Requirement', 'Description'], [
    ['FR1', 'Real-time data ingestion', 'Collects sensor data (vibration, temperature, pressure, current, speed, load) from machines through MQTT or the REST ingestion API.'],
    ['FR2', 'Anomaly detection', 'Continuously analyses incoming data to detect abnormal behaviour using an Isolation Forest model.'],
    ['FR3', 'RUL prediction', 'Estimates the Remaining Useful Life with a Random Forest model (optional GRU).'],
    ['FR4', 'Explainable alerts', 'Produces SHAP-based explanations that identify the sensors contributing to each alert.'],
    ['FR5', 'Real-time dashboard', 'Displays live equipment health, risk scores, RUL and sensor trends in the browser.'],
    ['FR6', 'Recommendations and work orders', 'Suggests an action from the predicted risk and root cause; the administrator assigns work orders and the engineer starts and completes them.'],
    ['FR7', 'History and reporting', 'Stores prediction and maintenance history for trend analysis, reports, CSV export and a cost / ROI view.'],
    ['FR8', 'User and role management', 'Secure login with role-based access; engineers see only the machines for which they hold an open work order.'],
  ]));
  push(H3('3.1.4', 'Non-Functional Requirements'));
  push(tabCaption('3.4', 'Non-functional requirements'));
  push(table([2000, 7026], ['Quality', 'Requirement'], [
    ['Performance', 'A new prediction for every machine at each sampling frame (2–10 s, configurable); API responses well below one second.'],
    ['Scalability', 'Machines and sensors are added from the user interface without code changes (single backend instance).'],
    ['Reliability', 'MQTT and WebSocket connections reconnect automatically; stored history keeps monitoring continuous.'],
    ['Usability', 'An intuitive dashboard and a mobile-friendly engineer application that need minimal training.'],
    ['Security', 'JWT login, bcrypt-hashed passwords, role-based access, CORS rules, device API key and login throttling.'],
    ['Maintainability', 'Modular architecture that allows the ML models and the user interface to be updated independently; automated tests.'],
    ['Portability', 'Deployable on-premises or in the cloud with Docker (hosted here on Vercel and Render).'],
  ]));
  push(H3('3.1.5', 'User Classes'));
  push(P('Two human roles use the system. The System Administrator manages users, machines, sensors, thresholds and work orders and sees every report. The Maintenance Engineer sees only the machines and alerts that belong to work orders assigned to them, can start and complete those work orders and cannot change any master data. A third, non-human actor, the sensor or machine (or the simulator), sends readings into the system.'));

  push(H2('3.2', 'System Architecture'));
  push(P('PredictiveX is built as a five-layer architecture, shown in Figure 3.1. Data flows upward from the machines: readings enter through the ingestion layer, are cleaned and analysed in the intelligence layer, stored in the database and pushed to the application layer, which serves the web applications over REST and WebSocket. A completed work order returns the machine to normal operation and resets its prediction state, closing the maintenance loop.'));
  push(image(f('architecture'), { maxW: 560, maxH: 600, alt: 'System architecture' }), figCaption('3.1', 'Layered system architecture'));
  [
    ['Data source and storage: ', 'machines with six sensor types (or the simulator) and a relational database holding readings, predictions, alerts, work orders and users.'],
    ['Data ingestion layer: ', 'an MQTT broker (topic predictivex/machines/{id}/sensors/{type}) and a REST endpoint POST /ingest/readings protected by an API key. Both feed the same ingestion queue.'],
    ['Intelligence layer: ', 'preprocessing, the Isolation Forest, the Random Forest RUL model, the SHAP explainer, the risk engine and the alert rules.'],
    ['Application layer: ', 'a FastAPI REST API with JWT authentication and role checks, a WebSocket manager for live updates, and the work-order and notification service.'],
    ['Presentation layer: ', 'a React administrator dashboard and a mobile-first engineer application.'],
  ].forEach(([a, b]) => push(bullet([r(a, { bold: true }), r(b)])));
  push(P('The system runs in two configurations. For local use, Docker Compose starts the backend, the frontend, MySQL, the Mosquitto broker and the sensor simulator on one computer. For the hosted demonstration (Figure 3.2) the React build is served by Vercel, the FastAPI backend with the trained models runs as a Docker web service on Render with a managed PostgreSQL database, and a sensor simulator on any computer posts readings to the REST ingestion endpoint.', sp));
  push(image(f('deployment'), { maxW: 540, maxH: 300, alt: 'Deployment' }), figCaption('3.2', 'Deployment architecture'));

  push(H2('3.3', 'Module Description'));
  push(P('The system is divided into eight cooperating modules, summarised in Table 3.5.'));
  push(tabCaption('3.5', 'Modules of PredictiveX'));
  push(table([2200, 4300, 2526], ['Module', 'Responsibility', 'Main code'], [
    ['Data acquisition', 'Receives readings from six sensor types via MQTT or REST; validates machine and sensor; queues and batches database writes.', 'services/ingestion.py, mqtt/client.py, api/readings.py'],
    ['Data preprocessing', 'Removes isolated spikes, forward-fills gaps, scales each value to the sensor’s normal range and builds sampling frames and features.', 'ml/preprocessing'],
    ['Anomaly detection', 'Isolation Forest trained on healthy data; raw scores are calibrated to a 0–1 score and four severities.', 'ml/anomaly_detection'],
    ['RUL prediction', 'Random Forest (optional GRU) predicts remaining useful life in hours with a confidence band from a window of 30 frames.', 'ml/rul_prediction'],
    ['Explainability', 'SHAP TreeExplainer ranks the sensors that push a prediction toward “anomalous”.', 'ml/explainability'],
    ['Risk and alerts', 'Combines anomaly, RUL and sensor deviation into a risk level, adds recommendations and creates de-duplicated alerts.', 'services/risk.py, recommendation.py, alerts.py'],
    ['Dashboards and work orders', 'REST API, WebSocket updates, role-based dashboards, work orders and notifications.', 'api/, websocket/, frontend/src'],
    ['Reports and administration', 'History, CSV export, cost / ROI estimate, thresholds, user and machine management.', 'api/reports.py, api/admin.py'],
  ]));

  push(H2('3.4', 'UML Diagrams / Data Flow Diagram'));
  push(H3('3.4.1', 'Use Case Diagram'));
  push(P('Figure 3.3 shows the use case diagram of PredictiveX. There are two human actors, the System Administrator and the Maintenance Engineer, who both specialise an abstract Authenticated User that shares the log-in, monitoring and alert use cases. Two system-side actors take part in the automatic workflow: the Sensor / Machine (or simulator) that sends readings, and the ML Engine that detects anomalies, predicts the RUL and generates the alert and its explanation.'));
  push(image(f('usecase'), { maxW: 520, maxH: 640, alt: 'Use case diagram' }), figCaption('3.3', 'Use case diagram'));
  push(tabCaption('3.6', 'Description of the main use cases'));
  push(table([2300, 1900, 4826], ['Use case', 'Actor', 'Description'], [
    ['Send sensor readings', 'Sensor / Machine', 'Publishes readings over MQTT or POSTs them with the device key; includes detection, prediction and alert generation.'],
    ['Monitor live dashboard', 'Administrator, Engineer', 'Views machine status, risk, RUL and sensor trends updated over WebSocket; the engineer sees only assigned machines.'],
    ['View explainable alert', 'Administrator, Engineer', 'Opens an alert to see the contributing sensors (SHAP), predicted RUL and the recommended action.'],
    ['Create and assign work order', 'Administrator', 'Creates a work order (optionally from an alert) with task, priority, due date and engineer; the alert is acknowledged and the engineer notified.'],
    ['Start / complete work order', 'Engineer', 'Starts the assigned work order and completes it with notes; the machine returns to service and its prediction state is reset.'],
    ['Manage users, machines, sensors', 'Administrator', 'Creates, edits and deletes accounts, machines and sensors, and sets thresholds and normal ranges.'],
    ['View reports and cost / ROI', 'Administrator', 'Reviews alert and maintenance history, exports CSV and reads the measured results and the assumption-based cost estimate.'],
  ]));
  push(H3('3.4.2', 'Class Diagram'));
  push(P('Figure 3.4 shows the domain classes, which correspond to the database tables. A Machine has many Sensors, and every Sensor records many SensorReadings. Each Prediction belongs to a Machine and is explained by AlertFactor rows (the SHAP result); an Alert is raised from a Prediction. A MaintenanceLog is the work order: it is created by an administrator (user_id) and assigned to an engineer (assigned_to_id). A Notification belongs to the user who receives it.'));
  push(image(f('class_domain'), { maxW: 540, maxH: 600, alt: 'Domain class diagram' }), figCaption('3.4', 'Class diagram: domain model'));
  push(P('The service classes that process the data are shown in Figure 3.5 (next page). The IngestionService passes frames to the AnalysisPipeline, which calls the AnomalyDetector, an RULModel implementation (Random Forest or GRU), the AnomalyExplainer, the RiskEngine and the AlertService, and publishes the results through the ConnectionManager.'));
  landscapeFigure('class_services', '3.5', 'Class diagram: processing services', 860, 520);
  push(H3('3.4.3', 'Sequence Diagram'));
  push(P('Two sequence diagrams describe the dynamic behaviour. Figure 3.6 (next page) follows a sensor reading from the machine to the dashboard: the reading is validated and queued, pushed live to the browser, cleaned and assembled into a frame, analysed by the models, evaluated by the risk engine, stored, and finally published as a prediction and an alert. When the user clicks Explain, the stored SHAP factors and the recommended action are returned. Figure 3.7 shows the work-order lifecycle: the administrator creates and assigns a work order, the engineer is notified and uses the mobile app to start and complete it, and the administrator sees the result with the engineer’s notes.'));
  landscapeFigure('seq_pipeline', '3.6', 'Sequence diagram: sensor reading to alert', 640, 560);
  landscapeFigure('seq_workorder', '3.7', 'Sequence diagram: work-order lifecycle', 700, 560);
  push(H3('3.4.4', 'ER Diagram and Database Design'));
  push(P('The data is stored in a relational database (MySQL, PostgreSQL or SQLite) accessed through SQLAlchemy; the schema is created and upgraded by Alembic migrations 0001 to 0003. The entity-relationship diagram is shown in Figure 3.8 (next page) and the tables are described in Table 3.7.'));
  landscapeFigure('er_diagram', '3.8', 'Entity-relationship diagram', 880, 500);
  push(tabCaption('3.7', 'Database tables'));
  push(table([2000, 4300, 2726], ['Table', 'Purpose', 'Key columns'], [
    ['users', 'Accounts and roles (admin, engineer); passwords stored as bcrypt hashes', 'user_id, username, role, is_active'],
    ['machines', 'Registered equipment', 'machine_id, machine_name, machine_type, location, status'],
    ['sensors', 'One row per sensor type of a machine, with unit and normal range', 'sensor_id, machine_id, sensor_type, normal_min, normal_max'],
    ['sensor_readings', 'Raw time series of readings (indexed by sensor and time)', 'reading_id, sensor_id, timestamp, value'],
    ['predictions', 'Stored model output per machine: anomaly, RUL, risk, recommendation', 'prediction_id, machine_id, anomaly_score, rul_hours, risk_level'],
    ['alert_factors', 'SHAP factors that explain a prediction', 'factor_id, prediction_id, sensor_type, shap_value, contribution'],
    ['alerts', 'Alerts with severity, message, recommendation and acknowledgement', 'alert_id, machine_id, prediction_id, severity, acknowledged'],
    ['maintenance_logs', 'Work orders: creator, assignee, priority, due, start, completion, notes', 'log_id, machine_id, assigned_to_id, status, scheduled_for'],
    ['notifications', 'Per-user notifications (for example “work order assigned to you”)', 'notification_id, user_id, machine_id, is_read'],
    ['app_settings', 'Administrator-editable thresholds and weights (key / JSON value)', 'key, value'],
  ]));
  push(H3('3.4.5', 'Data Flow Diagram'));
  push(P('The level-1 data flow diagram of Figure 3.9 shows six processes, four data stores and three external entities. Readings from the sensor enter process 1.0, which validates them against the sensor definitions in D4 and stores them in D1. Processes 2.0 to 4.0 turn readings into frames, scores, an RUL and an explanation, and write predictions and alerts to D2. Process 6.0 serves the dashboards and reports to both roles, while process 5.0 manages work orders and notifications between the administrator and the engineer using D3.'));
  push(image(f('dfd'), { maxW: 340, maxH: 640, alt: 'Data flow diagram' }), figCaption('3.9', 'Level-1 data flow diagram'));
  push(H3('3.4.6', 'Work-Order State Diagram'));
  push(P('A work order moves through the states of Figure 3.10. Only the administrator can create, reassign or cancel a work order; the engineer can only move an assigned work order from To do to In progress and from In progress to Completed. Illegal transitions are rejected by the server with an HTTP 409 response.'));
  push(image(f('wo_states'), { maxW: 560, maxH: 300, alt: 'Work-order states' }), figCaption('3.10', 'State diagram of a work order'));

  push(H2('3.5', 'Algorithm / Flowchart'));
  push(P('The processing below runs for every sampling frame of every machine; it is described step by step in Algorithms 3.1 to 3.3 and summarised as a flowchart in Figure 3.11. Raw values are cleaned and scaled to each sensor’s normal range so that the models are independent of units. Rolling statistics (24 features: value, rolling mean, rolling standard deviation and rate of change for each of the six sensors over the last 10 frames) feed the Isolation Forest and the SHAP explainer, while a window of the last 30 frames (30 features: last value, mean, standard deviation, slope and maximum per sensor) feeds the RUL model. The risk engine fuses the anomaly score, the RUL and the largest sensor deviation, and the recommendation rules and the alert engine produce the final alert with its explanation.'));
  push(codeCaption('Algorithm 3.1: Anomaly detection (Isolation Forest with calibrated score)'), codeBox(`TRAINING (once, offline)
 1. Collect healthy frames; clean and scale every sensor value to its normal range.
 2. Compute the 24 rolling features of each frame.
 3. Fit an Isolation Forest (200 trees) on healthy frames only.
 4. On a validation split: lo  = median raw score of healthy frames,
                           thr = 99th percentile of healthy frames,
                           hi  = 95th percentile of clearly faulty frames.
INFERENCE (every frame)
 5. raw = -score_samples(features)
 6. ema = 0.5 * ema + 0.5 * raw                      # smoothing against flicker
 7. anomaly_score = clip((ema - lo) / (hi - lo), 0, 1)
 8. is_anomaly = (ema >= thr);  severity = third of the span thr..hi`), afterCode());
  push(codeCaption('Algorithm 3.2: Remaining Useful Life prediction'), codeBox(`1. Take the last 30 frames of the machine (edge-padded while the history is shorter).
2. Summarise each sensor over the window: last, mean, std, slope, max   -> 30 features.
3. Every tree of the Random Forest predicts the RUL in frames; the mean is the
   estimate and the spread of the trees gives the confidence band.
4. Keep the last predictions and use their median (a single noisy estimate
   must not move the dashboard).
5. rul_hours = median_frames * hours_per_frame;  values at or above the cap
   (200 frames = 100 h) are shown as "healthy, at least the horizon".`), afterCode());
  push(codeCaption('Algorithm 3.3: Risk assessment and alert generation'), codeBox(`1. rul_risk = clip(1 - rul_hours / horizon, 0, 1) * (0.6 + 0.4 * confidence)
2. dev_risk = clip((max|z| - 1) / 2, 0, 1)        # worst sensor deviation
3. risk_score = (0.50 * anomaly_score + 0.35 * rul_risk + 0.15 * dev_risk) / 1.00
4. level = CRITICAL if score >= 0.80, HIGH if >= 0.55, MEDIUM if >= 0.30, else LOW
5. Safety override (only if the anomaly model flags the machine or a sensor is
   outside its range): RUL <= 24 h -> at least CRITICAL; RUL <= 72 h -> at least HIGH.
6. Explain with SHAP and add the rule-based recommendation for the level and cause.
7. Create an alert only after the condition persisted for the configured number of
   frames, suppress duplicates during the cool-down, and escalate immediately
   when a higher severity appears.`), afterCode());
  push(P('Figure 3.11 shows how the three algorithms are connected in the processing of one sampling frame.'));
  push(image(f('ml_pipeline'), { maxW: 400, maxH: 560, alt: 'Flowchart' }), figCaption('3.11', 'Flowchart of the processing pipeline'));

  // =================================================================== CHAPTER 4  IMPLEMENTATION
  push(chapterHead(4, 'IMPLEMENTATION'));
  push(H2('4.1', 'Implementation Details'));
  push(P('PredictiveX is implemented as a Python backend, a JavaScript frontend and a separate machine-learning package that is shared by the training scripts and the backend. The backend (backend/app) is organised by responsibility: api contains one router per resource, models contains the SQLAlchemy tables, services contains the ingestion queue, the analysis pipeline, the risk engine, recommendations and alert handling, and websocket contains the connection manager. The application start-up (lifespan) applies the database migrations, creates the first administrator from environment variables, loads the trained models, starts the ingestion worker and, if enabled, the MQTT consumer.'));
  push(P('The ml package holds the synthetic run-to-failure data generator, preprocessing, the models, the explainer and the evaluation code. Models are trained once (or baked into the Docker image at build time) and loaded at start-up. A sensor simulator can publish readings over MQTT or POST them to the REST endpoint, and can replay the real MetroPT-3 data.'));
  push(P('The frontend (frontend/src) is a single-page application. After login the user is routed to one of two shells depending on the role: the administrator shell with a sidebar, or the engineer shell with a bottom tab bar designed for phones. A WebSocket hook (useLive) keeps a live store of readings, predictions, alerts and notifications, and REST calls go through one API client that attaches the JWT and converts errors into readable messages. Destructive actions use an in-app confirmation dialog, and the forms validate input (for example dropdowns for machine type and factory location, and a date check for the installation date).'));
  push(H2('4.2', 'Module Implementation'));
  push(P('This section explains the implementation of the key modules with the actual code. The complete listings of the other files are in the Appendices.'));
  push(H3('4.2.1', 'Data acquisition: queueing and batched storage'));
  push(P('Readings from MQTT and REST are handed to IngestionService.submit, which only places them on a bounded queue so that devices are never blocked. A worker thread validates each reading against the sensor cache, publishes it live and groups readings into sampling frames. flush writes the buffered readings to the database in a single bulk insert. If a sensor was deleted while its readings were in flight, only that sensor’s readings are dropped and the rest of the batch is still stored (a defect found during load testing and fixed).'));
  push(codeCaption('Code 4.1: Queueing and batched storage (services/ingestion.py)'), codeBox(S.ingest), afterCode());
  push(H3('4.2.2', 'Anomaly detection with calibrated scores'));
  push(P('The Isolation Forest is trained on healthy frames only (novelty detection). Its raw score is then mapped to a 0–1 anomaly score using percentiles measured on a validation split: the median healthy score maps to 0, the 99th percentile of healthy frames is the alarm threshold (about 1% false alarms) and the 95th percentile of clearly faulty frames maps to 1. Severity levels are equal thirds between the threshold and the upper anchor.'));
  push(codeCaption('Code 4.2: Training and score calibration (ml/anomaly_detection/model.py)'), codeBox(S.anomaly_fit), afterCode());
  push(H3('4.2.3', 'Analysis pipeline: anomaly score and RUL'));
  push(P('For every completed frame the AnalysisPipeline computes rolling features, scores them, smooths the score over consecutive frames to suppress flicker and then asks the RUL model for a prediction on the last 30 frames. The median of the recent RUL predictions is used so a single noisy estimate does not move the dashboard.'));
  push(codeCaption('Code 4.3: Anomaly and RUL steps (services/pipeline.py)'), codeBox(S.analyze), afterCode());
  push(H3('4.2.4', 'Risk engine'));
  push(P('The risk engine fuses three signals into one score between 0 and 1: the anomaly score, the RUL risk (scaled by the model’s confidence) and the deviation of the most abnormal sensor. Thresholds and weights are editable by the administrator. Safety overrides force at least HIGH or CRITICAL when the predicted RUL is short, but only when the anomaly model or a sensor outside its range corroborates the estimate.'));
  push(codeCaption('Code 4.4: Risk assessment (services/risk.py)'), codeBox(S.risk), afterCode());
  push(H3('4.2.5', 'Explainability with SHAP'));
  push(P('A SHAP TreeExplainer attributes the Isolation Forest’s decision to its 24 features. The values are summed per sensor, only the contributions that push toward “anomalous” are kept, and each sensor’s share of the total is reported together with its most influential feature. This is what allows the interface to say, for example, that pressure contributes 45% and vibration 27% to an alert.'));
  push(codeCaption('Code 4.5: Per-sensor SHAP contribution (ml/explainability/shap_explainer.py)'), codeBox(S.shap), afterCode());
  push(H3('4.2.6', 'Authentication and role-based access'));
  push(P('Every protected endpoint depends on get_current_user, which decodes the JWT, loads the user and rejects inactive accounts. Administrator-only endpoints depend on require_admin. An engineer may access a machine only while holding an open (scheduled or in-progress) work order for it, which is enforced by check_machine_access and engineer_machine_ids.'));
  push(codeCaption('Code 4.6: JWT dependency and role checks (api/deps.py)'), codeBox(S.rbac), afterCode());
  push(H3('4.2.7', 'Work-order lifecycle rules'));
  push(P('update_work_order enforces who may change what. An engineer may change only the status and the completion notes of their own work orders and only along To do → In progress → Completed; anything else returns 403 or 409. When the status changes, the machine status and the prediction state are kept consistent, and a reassignment creates a notification for the new engineer.'));
  push(codeCaption('Code 4.7: Work-order update (api/maintenance.py)'), codeBox(S.wo_update), afterCode());
  push(H2('4.3', 'Tools and Technologies Used'));
  push(P('The technologies used in each layer are listed in Table 4.1, and the main libraries with their minimum versions (taken from the project’s requirement files) in Table 4.2.'));
  push(tabCaption('4.1', 'Technology stack'));
  push(table([2200, 3300, 3526], ['Layer', 'Technology', 'Used for'], [
    ['Frontend', 'React 18, Vite, Bootstrap 5, Recharts', 'Administrator dashboard, engineer mobile app, live charts'],
    ['Backend API', 'FastAPI, Pydantic, Uvicorn', 'REST endpoints, validation, WebSocket'],
    ['Security', 'PyJWT, bcrypt', 'Token login, password hashing, role checks'],
    ['Persistence', 'SQLAlchemy 2, Alembic; MySQL / PostgreSQL / SQLite', 'ORM, migrations, storage'],
    ['Messaging', 'MQTT (Mosquitto, paho-mqtt), REST ingestion', 'Sensor data transport'],
    ['Machine learning', 'scikit-learn, SHAP, NumPy, pandas; optional Keras GRU', 'Anomaly detection, RUL, explanations'],
    ['DevOps', 'Docker Compose, Git, Vercel, Render', 'Local and cloud deployment'],
    ['Quality', 'pytest, Vitest, headless Chrome', 'Unit, integration, role/security and UI tests'],
  ]));
  push(tabCaption('4.2', 'Main libraries and minimum versions'));
  push(table([2100, 2500, 2100, 2326], ['Backend library', 'Version', 'Frontend library', 'Version'], [
    ['FastAPI', '0.115 or later', 'React / React DOM', '18.3'],
    ['Uvicorn', '0.30 or later', 'React Router', '6.26'],
    ['SQLAlchemy', '2.0.30 or later', 'Bootstrap', '5.3'],
    ['Alembic', '1.13 or later', 'Recharts', '2.13'],
    ['PyJWT / bcrypt', '2.8 / 4.1 or later', 'Vite', '5.4'],
    ['paho-mqtt', '2.1 or later', 'Vitest', '2.1'],
    ['scikit-learn', '1.5 or later', 'Bootstrap Icons', '1.11'],
    ['SHAP', '0.46 or later', 'Node.js', '18 or later'],
  ]));

  // =================================================================== CHAPTER 5  RESULTS AND TESTING
  push(chapterHead(5, 'RESULTS AND TESTING'));
  push(H2('5.1', 'Screenshots and Outputs'));
  push(P('The following screenshots were captured from the running application. They show the administrator interface, the explainable alert, work-order management and the engineer’s mobile application.'));
  const shots = [
    ['UI-01_login_page', '5.1', 'Login page'],
    ['UI-03_admin_dashboard', '5.2', 'Administrator dashboard'],
    ['UI-05_machines_list', '5.3', 'Machines list'],
    ['UI-06_add_machine_form', '5.4', 'Add machine form'],
    ['UI-08_add_machine_confirmation', '5.5', 'Add machine confirmation'],
    ['UI-21_explainable_alert', '5.6', 'Explainable alert'],
    ['UI-10_work_order_form', '5.7', 'Create work order form'],
    ['UI-18_admin_sees_completed_job', '5.8', 'Work orders list (administrator)'],
    ['UI-22_predictions', '5.9', 'Predictions page'],
    ['UI-23_reports_roi', '5.10', 'Reports with cost / ROI panel'],
    ['UI-25_settings_benchmarks', '5.11', 'Model analytics and benchmarks'],
  ];
  shots.forEach(([n, id, cap]) => { push(image(shot(n), { maxW: 540, maxH: 330, natural: false, alt: cap }), figCaption(id, cap)); });
  const mob = [['UI-12_engineer_home_mobile', '(a) home'], ['UI-13_engineer_notification', '(b) notification'], ['UI-14_engineer_work_order', '(c) work order'], ['UI-16_engineer_complete_dialog', '(d) completion']];
  const nb0 = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
  const noB = { top: nb0, bottom: nb0, left: nb0, right: nb0 };
  const cw = Math.floor(L.W / 4);
  push(new Table({ width: { size: cw * 4, type: WidthType.DXA }, columnWidths: [cw, cw, cw, cw], alignment: AlignmentType.CENTER, rows: [new TableRow({ cantSplit: true, children: mob.map(([n, c]) => new TableCell({
    width: { size: cw, type: WidthType.DXA }, borders: noB, margins: { top: 40, bottom: 40, left: 40, right: 40 },
    children: [image(shot(n), { maxW: 138, maxH: 300, natural: false, alt: c }), new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 0 }, children: [r(c, { size: 24 })] })] })) })] }));
  push(figCaption('5.12', 'Engineer mobile application'));

  push(H2('5.2', 'Testing and Validation'));
  push(P(`The system was tested at five levels: unit and API integration tests (pytest, ${totals.be} tests), frontend unit tests (Vitest, ${totals.fe} tests), a live role and security end-to-end script (${totals.lv} checks with an administrator and three engineers), browser end-to-end tests driven through headless Chrome (${totals.ui} cases with screenshots) and performance checks (${totals.pf} checks). All ${grand} cases passed. The complete test cases are in the separate Testing and Test Cases Report.`));
  push(tabCaption('5.1', 'Test summary'));
  push(table([3300, 2300, 1100, 1100, 1226], ['Level', 'Tool', 'Cases', 'Passed', 'Failed'], [
    ['Unit and API integration', 'pytest', String(totals.be), String(totals.be), '0'],
    ['Frontend unit', 'Vitest', String(totals.fe), String(totals.fe), '0'],
    ['Live role and security checks', 'Python script', String(totals.lv), String(totals.lv), '0'],
    ['Browser UI end-to-end', 'Headless Chrome', String(totals.ui), String(totals.ui), '0'],
    ['Performance and load', 'Python script', String(totals.pf), String(totals.pf), '0'],
    ['Total', '', String(grand), String(grand), '0'],
  ], { align: [null, null, AlignmentType.CENTER, AlignmentType.CENTER, AlignmentType.CENTER] }));
  push(P('The test design combined equivalence classes and boundary values (for example valid and invalid priorities, dates and ROI inputs), role-based access testing (every endpoint called without a token, as an engineer and as an administrator, and every engineer checked against every other engineer’s data), state-transition testing of the work order, negative and security testing (forged, tampered and expired tokens, SQL-injection style input, brute-force lock-out, script text in names, CORS from a foreign origin) and regression tests for every defect found.', sp));
  push(P('Testing found and fixed six defects, shown in Table 5.2.'));
  push(tabCaption('5.2', 'Defects found during testing and their fixes'));
  push(table([600, 4300, 4126], ['ID', 'Defect', 'Fix'], [
    ['D1', 'The cost / ROI report took about 3 s because it loaded every stored prediction of the last 7 days.', 'The report no longer loads predictions; the response time is now about 10 ms.'],
    ['D2', 'A machine deleted while its readings were queued made the database reject the whole batch, losing other machines’ readings.', 'The batch is stored sensor by sensor on a foreign-key error; only the deleted sensor’s readings are dropped.'],
    ['D3', 'Delete and cancel confirmations used the browser’s own pop-up.', 'An in-app confirmation dialog is used for every destructive action.'],
    ['D4', 'The installation date accepted a six-digit year; the due date was a locale-dependent single box.', 'The year is limited to four digits with a range check; the due date is a date plus a 24-hour time with presets.'],
    ['D5', 'A machine added in the interface stayed Offline because the simulator read the machine list only at start-up.', 'The simulator re-reads the list every 30 s; a machine that never reported shows “Awaiting data”.'],
    ['D6', 'The dashboard charts defaulted to the riskiest machine even if it had never reported.', 'The default is the riskiest machine that is actually reporting.'],
  ]));

  push(H2('5.3', 'Results and Discussion'));
  push(P('Table 5.3 gives the accuracy of the models on machines that were held out during training, and on the public real-world benchmarks. The Random Forest’s error is about four times lower than the best naive baseline overall and 12 to 16 times lower near failure. The anomaly detector reaches a recall of 99% on simulated faults with about 1.5% false alarms on healthy data. On the real MetroPT-3 compressor it detects all four documented failures, although window-level precision is modest and the alarms were raised 10 to 40 minutes after the start of the documented failure periods, so there was no early warning on those air-leak events. These results are reported as measured; accuracy on a real plant must be confirmed by a pilot.'));
  push(tabCaption('5.3', 'Model evaluation results'));
  push(table([3300, 2800, 2926], ['Measure', 'Result', 'Data'], [
    ['Anomaly: precision / recall / F1', `${an.precision.toFixed(2)} / ${an.recall.toFixed(2)} / ${an.f1.toFixed(2)}`, 'Held-out simulated machines'],
    ['Anomaly: false-alarm rate on healthy data', `${(an.false_alarm_rate_healthy * 100).toFixed(2)}%`, 'Held-out simulated machines'],
    ['RUL: MAE / RMSE (frames)', `${rf.mae_frames.toFixed(1)} / ${rf.rmse_frames.toFixed(1)}`, 'Held-out simulated machines'],
    ['RUL baseline (predict training mean): MAE', `${nb.predict_train_mean.mae_frames.toFixed(1)} frames`, 'Held-out simulated machines'],
    ['RUL on NASA C-MAPSS FD001: RMSE / MAE', `${T.bench.rul_cmapss_fd001.test.rmse_cycles.toFixed(1)} / ${T.bench.rul_cmapss_fd001.test.mae_cycles.toFixed(1)} cycles`, 'Public turbofan data (100 engines)'],
    ['Anomaly on MetroPT-3: ROC-AUC; failures detected', `${mpi.roc_auc.toFixed(3)}; ${(mpi.events || []).filter((e) => e.detected).length} of ${(mpi.events || []).length}`, 'Real metro compressor, 2020'],
  ]));
  push(P(`Performance was measured on the local Docker stack (Table 5.4). Every read endpoint answered with a 95th-percentile time below ${Math.ceil(worstP95 / 10) * 10} ms, 20 simultaneous users received answers with a 95th-percentile time of ${perf.concurrency.p95_ms.toFixed(0)} ms, ingestion handled about ${perf.ingestion.readings_per_s.toFixed(0)} readings per second, and a reading appeared on the dashboard about ${perf.reading_to_dashboard.p50_ms.toFixed(0)} ms after it was posted.`, sp));
  push(tabCaption('5.4', 'Performance results'));
  push(table([3900, 2400, 2726], ['Measure', 'Target', 'Result'], [
    ['Read endpoints, 95th-percentile response time', '< 500 ms', `${worstP95.toFixed(0)} ms (worst endpoint)`],
    ['20 simultaneous users, 95th percentile', '< 1000 ms', `${perf.concurrency.p95_ms.toFixed(0)} ms (${perf.concurrency.req_per_s} requests/s)`],
    ['Ingestion throughput', '>= 50 readings/s', `${perf.ingestion.readings_per_s.toFixed(0)} readings/s`],
    ['Reading to dashboard (WebSocket), 95th percentile', '< 250 ms', `${perf.reading_to_dashboard.p95_ms.toFixed(0)} ms`],
    ['Cost / ROI report, 95th percentile', '< 500 ms', `${ep['GET /reports/roi'].p95_ms.toFixed(0)} ms`],
  ]));
  push(P('In discussion, the results show that the full chain from reading to explained alert to work order works end to end, that role separation holds under attack-style inputs, and that response times are comfortably within what live monitoring needs on a single instance. The honest limits are that the live demonstration is fed by a simulator, that performance was measured on one developer computer rather than a plant-sized deployment, and that the real-data benchmarks show weaker numbers than the simulated machines. These limits are the natural focus of the future work.', sp));

  // =================================================================== CHAPTER 6  CONCLUSION AND FUTURE ENHANCEMENT
  push(chapterHead(6, 'CONCLUSION AND FUTURE ENHANCEMENT'));
  push(H2('6.1', 'Conclusion'));
  push(P('PredictiveX transforms raw industrial sensor data into actionable maintenance intelligence by combining anomaly detection, Remaining Useful Life prediction and Explainable AI. By identifying equipment degradation early and explaining the reasons behind each prediction, the system helps move a plant from reactive maintenance toward proactive, data-driven operation. Alerts are not left as notifications: they become work orders that are assigned to engineers, tracked to completion and reflected in reports.'));
  push(P(`The project delivered a complete full stack system: a secured REST API with role-based access, real-time ingestion over MQTT and REST, two trained models with an explainer and a risk engine, a React administrator dashboard and a separate mobile-first engineer application, notifications, reports with a cost view, Docker-based deployment and a hosted demonstration on Vercel and Render. It was verified by ${grand} automated test cases, all of which passed.`));
  push(P('The main limitation is that live demonstration data is simulated, so the accuracy measured on simulated machines is not evidence of accuracy on real equipment. The independent benchmarks on NASA C-MAPSS and MetroPT-3 give a more cautious picture and are reported openly. A pilot with real plant data is the necessary next step.'));
  push(H2('6.2', 'Future Enhancements'));
  [
    'Pilot on a real plant and retrain the models on real, labelled run-to-failure data; add per-machine-type models.',
    'Automatic assignment of work orders to the most suitable available engineer based on skills, location and workload.',
    'Digital-twin views of each machine and what-if simulation of maintenance timing.',
    'Edge deployment of the models on gateways for plants with limited connectivity.',
    'Secure industrial IoT integration: TLS and authentication for MQTT, OPC UA and PLC gateways.',
    'Spare-part and inventory integration, and calendar-based scheduling that groups related jobs.',
    'Native mobile application with push notifications and offline completion of work orders.',
  ].forEach((t) => push(bullet(t)));
  flush(false);

  // =================================================================== REFERENCES / BIBLIOGRAPHY
  push(H1plain('REFERENCES / BIBLIOGRAPHY', 'REFERENCES / BIBLIOGRAPHY'));
  const refs = [
    'Choi, H., Kim, D., Kim, J., Kim, J., & Kang, P. (2022). Explainable anomaly detection framework for predictive maintenance in manufacturing systems. Applied Soft Computing, 125, 109147. DOI: 10.1016/j.asoc.2022.109147.',
    'Xu, T., Han, G., Zhu, H., Taleb, T., & Peng, J. (2024). Multi-Resolution LSTM-Based Prediction Model for Remaining Useful Life of Aero-Engine. IEEE Transactions on Vehicular Technology, 73(2), 1931–1941. DOI: 10.1109/TVT.2023.3319377.',
    'Khalifeh, A., & AlMeqdadi, S. (2024). Machine Learning-Based Remaining Useful Life Predictions and Its Application on Predictive Maintenance. 2024 International Conference on Research and Education in Mechatronics (REM). DOI: 10.1109/REM63063.2024.10735638.',
    'Lundberg, S. M., & Lee, S.-I. (2017). A Unified Approach to Interpreting Model Predictions. Advances in Neural Information Processing Systems (NeurIPS).',
    'Cabello de los Cobos de Toro, L., Lamo, P., & Rainer, J. J. (2026). An explainable and agnostic AutoML-based framework for multi-objective predictive maintenance. Array, 31, 101117. DOI: 10.1016/j.array.2026.101117.',
    'Liu, F. T., Ting, K. M., & Zhou, Z.-H. (2008). Isolation Forest. Proceedings of the 8th IEEE International Conference on Data Mining (ICDM), 413–422.',
    'Breiman, L. (2001). Random Forests. Machine Learning, 45(1), 5–32.',
    'Saxena, A., Goebel, K., Simon, D., & Eklund, N. (2008). Damage propagation modeling for aircraft engine run-to-failure simulation. International Conference on Prognostics and Health Management (PHM).',
    'Veloso, B., Ribeiro, R. P., Gama, J., & Pereira, P. M. (2022). The MetroPT dataset for predictive maintenance. Scientific Data, 9, 764.',
    'Pedregosa, F., et al. (2011). Scikit-learn: Machine Learning in Python. Journal of Machine Learning Research, 12, 2825–2830.',
    'FastAPI documentation, https://fastapi.tiangolo.com; React documentation, https://react.dev; Eclipse Mosquitto, https://mosquitto.org.',
  ];
  refs.forEach((t, i) => push(new Paragraph({ alignment: AlignmentType.JUSTIFIED, spacing: { line: 360, after: 120 }, indent: { left: 540, hanging: 540 }, children: [r(`[${i + 1}]\t${t}`)], tabStops: [{ type: 'left', position: 540 }] })));
  flush(false);

  // =================================================================== APPENDICES (SOURCE CODE)
  push(H1plain('APPENDICES (SOURCE CODE)', 'APPENDICES (SOURCE CODE)'));
  push(L.body([r('SOURCE CODE', { bold: true, size: 26 })], { alignment: AlignmentType.LEFT, spacing: { after: 120, line: 276 } }));
  const A = (no, title, intro, codes) => {
    push(H3(`A.${no}`, title));
    if (intro) push(P(intro));
    codes.forEach(([cap, code]) => { push(codeCaption(cap), codeBox(code), afterCode()); });
  };
  A(1, 'Project Structure', 'The main folders and files of the project:', [['Project folder structure', S.tree]]);
  A(2, 'Installation and Run Commands', 'Terminal commands to install, train, run and containerise the project:', [['Installation commands', S.install]]);
  A(3, 'Database Connection', 'The SQLAlchemy engine supports MySQL, PostgreSQL and SQLite; hosted database URLs are normalised in the settings.', [['database.py', S.db_engine], ['config.py (excerpt)', S.settings_db]]);
  A(4, 'Environment Variables', 'Configuration is read from environment variables (example file with placeholder values only):', [['.env.example', S.env]]);
  A(5, 'User Model', null, [['models/user.py', S.user_model]]);
  A(6, 'Password Hashing and Registration', 'Passwords are hashed with bcrypt before storage; only an administrator can create users.', [['security.py', S.hash], ['api/users.py', S.register]]);
  A(7, 'Login and JWT Generation', null, [['api/auth.py', S.login], ['security.py', S.jwt]]);
  A(8, 'Authentication Middleware', 'The JWT dependency and the role / ownership checks are listed as Code 4.6 in Chapter 4.', []);
  A(9, 'Create API', 'Creating a machine with its default sensors, and creating a work order:', [['api/machines.py: create_machine', S.create_machine], ['api/maintenance.py: create_work_order', S.create_wo]]);
  A(10, 'Read API', 'Listing machines (engineers see only their own) and REST ingestion of sensor readings:', [['api/machines.py: list_machines', S.read_list], ['api/readings.py: ingest_readings', S.read_readings]]);
  A(11, 'Update API', 'Updating a work order is listed as Code 4.7 in Chapter 4.', []);
  A(12, 'Delete API', null, [['api/machines.py: delete_machine', S.delete]]);
  A(13, 'Routes and Main Server File', 'All routers are registered in main.py; the lifespan function starts the models, the ingestion worker and MQTT.', [['main.py: routers', S.routes], ['main.py: lifespan', S.main]]);
  A(14, 'React Login Component', null, [['frontend/src/pages/Login.jsx', S.react_login]]);
  A(15, 'API Client, Live Updates and Dashboard Logic', 'One API client adds the JWT and converts errors; a WebSocket hook receives live events; the dashboard combines both.', [['frontend/src/services/api.js', S.api_client], ['frontend/src/hooks/useLive.jsx (WebSocket connection)', S.live_ws], ['frontend/src/pages/Dashboard.jsx (excerpt)', S.dash]]);
  A(16, 'REST API Request and Response Examples', 'Requests and responses from the running system (token and password masked, long values shortened):', [
    ['Request: log in', S.rest_login_req], ['Response: log in', S.rest_login_res],
    ['Request: ingest sensor readings', S.rest_ingest_req], ['Response: ingest', S.rest_ingest_res],
  ]);
  flush(false);
  return blocks;
};
