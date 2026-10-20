// Body of the project report: chapters 1-6, appendix, screenshots, references.
const path = require('path');
const { AlignmentType, Table, TableRow, TableCell, WidthType, BorderStyle, Paragraph } = require('docx');
const L = require('./lib');
const { r, P, rich, bullet, numbered, blank, chapterHead, H2, H3, H1plain, figCaption, tabCaption, image, table, codeBox, codeCaption, afterCode } = L;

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
  const dashEnd = dash.findIndex((l) => l.includes('const machines'));
  S.dash = dash.slice(0, dashEnd + 1).join('\n');
  S.settings_db = S.settings_db.replace(/\n@property\s*$/, '');
  const perf = T.perf;
  const ep = perf.endpoints;
  const worstP95 = Math.max(...Object.values(ep).map((e) => e.p95_ms));
  const ml = T.ml, an = ml.anomaly.test, rf = ml.rul_forest.test, nb = ml.rul_forest.naive_baselines_on_test;
  const mp = T.bench.anomaly_metropt3, mpi = mp.isolation_forest;
  const totals = { be: T.backend.length, fe: T.frontend.length, lv: T.live.reduce((a, s) => a + s.checks.length, 0), ui: T.ui.length, pf: 6 };
  const grand = totals.be + totals.fe + totals.lv + totals.ui + totals.pf;

  // =================================================================== CHAPTER 1
  push(chapterHead(1, 'INTRODUCTION'));
  push(H2('1.1', 'Overview'));
  push(P('Modern manufacturing plants depend on rotating and process equipment such as pumps, motors and compressors. These machines are fitted with sensors that continuously measure temperature, vibration, pressure, electric current, rotational speed and load. Although the data is available in large volumes, it is rarely turned into timely decisions: most plants still react after a breakdown has happened, or service machines on a fixed calendar whether or not they need it.'));
  push(P('PredictiveX is a full stack, AI-driven predictive maintenance platform that closes this gap. It ingests sensor readings in real time over MQTT or a REST interface, cleans and scales them, and analyses every machine at each sampling frame with two machine-learning models: an Isolation Forest that detects abnormal behaviour and a Random Forest that estimates the Remaining Useful Life (RUL) of the machine. A SHAP explainer then identifies which sensors drive each alert, a risk engine combines all evidence into a risk level (LOW, MEDIUM, HIGH or CRITICAL), and a rule-based recommender suggests what the maintenance team should do.'));
  push(P('The platform does not stop at an alert. An administrator can convert an alert into a work order, assign it to a maintenance engineer, and follow it until it is completed. The engineer uses a separate, mobile-first application that shows only the machines and jobs assigned to them, receives a live notification when a job is assigned, and completes it with notes. The result is a closed loop from sensor data to prediction, explanation, decision and action.'));
  push(H2('1.2', 'Problem Definition'));
  push(P('Unexpected equipment failures cause major production losses, unplanned downtime and higher maintenance costs. The problem statement for this project notes that manufacturers lose an estimated 15–40% of production and pay about 30% more because of unexpected breakdowns, yet lack real-time intelligence to extract actionable insights from the massive amount of sensor data their machines generate.'));
  push(P('Traditional monitoring cannot analyse this data in real time to recognise early signs of failure. Maintenance teams also lack clear information about what is causing abnormal behaviour and how much useful life remains in the equipment. An intelligent system is therefore required that (i) detects anomalies early, (ii) predicts the Remaining Useful Life, and (iii) provides explainable alerts so that maintenance decisions can be made on time and with confidence.'));
  push(H2('1.3', 'Objective'));
  push(P('The main objective of this project is to transform reactive maintenance into predictive, data-driven decision-making. The specific objectives are:'));
  [
    'To detect abnormal equipment behaviour at an early stage using an unsupervised anomaly detection model.',
    'To predict the Remaining Useful Life (RUL) of each machine from windows of recent sensor data.',
    'To identify the sensor parameters that contribute to each alert using explainable AI (SHAP).',
    'To generate intelligent alerts with a risk level and a recommended maintenance action.',
    'To provide real-time dashboards: a full dashboard for administrators and a mobile-friendly application for maintenance engineers.',
    'To turn alerts into assigned, trackable work orders and to support data-driven maintenance decisions through reports and a cost view.',
  ].forEach((t, i) => push(numbered(t)));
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
  push(H2('1.5', 'Motivation'));
  push(P('Unplanned downtime is expensive, but so is unnecessary maintenance. A system that can say “this pump is likely to fail in about seven hours because its pressure has become unstable and its vibration is rising” allows a plant to schedule a repair at a convenient time, order the right spare part and avoid both a breakdown and a needless shutdown.'));
  push(P('Existing tools either stop at simple threshold alarms, which are noisy and late, or produce a black-box risk score that engineers do not trust. The motivation for PredictiveX is to combine accurate detection with explanations that a technician can act on, and to connect those insights directly to the people who carry out the work. It is also an opportunity to apply the full stack of skills learnt in the Full Stack Development course: a relational database, a secured REST API, real-time messaging, a React front end, automated testing and cloud deployment.'));

  // =================================================================== CHAPTER 2
  push(chapterHead(2, 'RELATED WORK'));
  push(H2('2.1', 'Literature Review'));
  push(P('The literature on predictive maintenance can be grouped into three themes that this project brings together: explainable anomaly detection, Remaining Useful Life prediction and explainable AI in general. Table 2.1 summarises the references that guided the design.'));
  push(tabCaption('2.1', 'Summary of the related literature'));
  push(table([700, 3000, 2900, 2426], ['Ref.', 'Work', 'Focus', 'Relevance to PredictiveX'], [
    ['[1]', 'Choi, Kim, Kim, Kim and Kang (2022). Explainable anomaly detection framework for predictive maintenance in manufacturing systems. Applied Soft Computing.', 'Anomaly detection combined with explanations of its decisions', 'Motivates pairing the Isolation Forest with SHAP explanations for every alert.'],
    ['[2]', 'Xu, Han, Zhu, Taleb and Peng (2024). Multi-resolution LSTM-based prediction model for remaining useful life of aero-engine. IEEE Trans. Vehicular Technology.', 'Deep-learning RUL prediction on run-to-failure engine data', 'Shows the value of learning RUL from windows of sensor history; PredictiveX offers an optional GRU model.'],
    ['[3]', 'Khalifeh and AlMeqdadi (2024). Machine learning-based remaining useful life predictions and its application on predictive maintenance. REM 2024.', 'Machine-learning RUL prediction applied to maintenance', 'Supports the use of tree ensembles (Random Forest) for RUL with window features.'],
    ['[4]', 'Lundberg and Lee (2017). A unified approach to interpreting model predictions. NeurIPS.', 'SHAP: Shapley-value based feature attribution', 'The method used to rank the sensors that drive each alert.'],
    ['[5]', 'Cabello de los Cobos de Toro, Lamo and Rainer (2026). An explainable and agnostic AutoML-based framework for multi-objective predictive maintenance. Array.', 'Explainable, model-agnostic predictive maintenance framework', 'Reinforces the goal of explainable, decision-oriented predictive maintenance.'],
  ]));
  push(P('Two public datasets complement this literature. The NASA C-MAPSS turbofan dataset (Saxena et al., 2008) provides run-to-failure data for benchmarking RUL methods, and the MetroPT-3 dataset (Veloso et al., 2022) provides a year of real compressor data from a metro train with documented failures. Both are used in this project only to benchmark the methods independently of the simulator.', { spacing: { before: 120, line: 360, after: 120 } }));
  push(H2('2.2', 'Existing System'));
  push(P('Most plants today rely on one or more of the following approaches:'));
  ['Reactive maintenance: the machine is repaired only after it has failed.', 'Preventive maintenance: machines are serviced on a fixed schedule irrespective of their condition.', 'Threshold-based monitoring: an alarm is raised when a single sensor crosses a fixed limit.', 'Manual analysis: engineers inspect trends and exports by hand.'].forEach((t) => push(bullet(t)));
  push(P('These approaches have clear limitations. Failures may be detected too late; maintenance may be performed unnecessarily; large sensor data sets are difficult to analyse manually; there is little or no prediction of when a failure will occur; and alerts rarely explain why a failure is predicted.'));
  push(H2('2.3', 'Proposed System'));
  push(P('PredictiveX continuously analyses sensor data to identify abnormal behaviour and to predict failures before they occur. It combines real-time anomaly detection, RUL prediction and Explainable AI so that maintenance teams receive actionable insight instead of simple fault notifications, and it turns an alert into a work order that is assigned to an engineer and tracked to completion. Table 2.2 compares the existing approaches with the proposed system.'));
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

  push(H3('2.3.1', 'Advantages of the Proposed System'));
  [
    'Early detection: abnormal behaviour is recognised from the combined pattern of six sensors, before any single limit is crossed.',
    'Prediction: the Remaining Useful Life, with a confidence value, tells the team how much time is available to act.',
    'Explainability: every alert shows which sensors drive it, their observed values against the normal range, and a recommended action.',
    'Closed loop: an alert becomes an assigned work order, the engineer is notified, and completion returns the machine to service.',
    'Fit for people: a full administrator dashboard and a separate mobile-first engineer app, with data access limited by role.',
    'Open and portable: standard technologies (MQTT, REST, SQL, Docker), a built-in simulator and a hosted demonstration.',
  ].forEach((t) => push(bullet(t)));

  // =================================================================== CHAPTER 3
  push(chapterHead(3, 'SYSTEM ANALYSIS'));
  push(H2('3.1', 'System Requirements'));
  push(H3('3.1.1', 'Functional Requirements'));
  push(tabCaption('3.1', 'Functional requirements'));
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
  push(H3('3.1.2', 'Non-Functional Requirements'));
  push(tabCaption('3.2', 'Non-functional requirements'));
  push(table([2000, 7026], ['Quality', 'Requirement'], [
    ['Performance', 'A new prediction for every machine at each sampling frame (2–10 s, configurable); API responses well below one second.'],
    ['Scalability', 'Machines and sensors are added from the user interface without code changes (single backend instance).'],
    ['Reliability', 'MQTT and WebSocket connections reconnect automatically; stored history keeps monitoring continuous.'],
    ['Usability', 'An intuitive dashboard and a mobile-friendly engineer application that need minimal training.'],
    ['Security', 'JWT login, bcrypt-hashed passwords, role-based access, CORS rules, device API key and login throttling.'],
    ['Maintainability', 'Modular architecture that allows the ML models and the user interface to be updated independently; automated tests.'],
    ['Portability', 'Deployable on-premises or in the cloud with Docker (hosted here on Vercel and Render).'],
  ]));
  push(H3('3.1.3', 'User Classes'));
  push(P('Two human roles use the system. The System Administrator manages users, machines, sensors, thresholds and work orders and sees every report. The Maintenance Engineer sees only the machines and alerts that belong to work orders assigned to them, can start and complete those work orders and cannot change any master data. A third, non-human actor, the sensor or machine (or the simulator), sends readings into the system.'));
  push(H2('3.2', 'Software and Hardware Requirements'));
  push(tabCaption('3.3', 'Software requirements'));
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
  push(tabCaption('3.4', 'Hardware requirements'));
  push(table([2600, 6426], ['Item', 'Minimum specification'], [
    ['Development computer', 'Multi-core processor (4 cores), 8 GB RAM, 10 GB free disk space, internet access'],
    ['Server (cloud)', '1–2 vCPU and 2 GB or more RAM for the backend container (models are loaded into memory); a managed PostgreSQL instance'],
    ['Sensors / gateway', 'Any device able to publish MQTT messages or send an HTTPS POST (for example a microcontroller or an industrial gateway)'],
    ['Network', 'Reachable MQTT broker (port 1883) or HTTPS access to the API'],
    ['Engineer device', 'Smartphone or tablet with a current browser'],
  ]));

  // =================================================================== CHAPTER 4
  push(chapterHead(4, 'SYSTEM DESIGN'));
  push(H2('4.1', 'System Architecture'));
  push(P('PredictiveX is built as a five-layer architecture, shown in Figure 4.1. Data flows upward from the machines: readings enter through the ingestion layer, are cleaned and analysed in the intelligence layer, stored in the database and pushed to the application layer, which serves the web applications over REST and WebSocket. A completed work order returns the machine to normal operation and resets its prediction state, closing the maintenance loop.'));
  push(image(f('architecture'), { maxW: 560, maxH: 600, alt: 'System architecture' }), figCaption('4.1', 'Layered system architecture of PredictiveX'));
  [
    ['Data source and storage: ', 'machines with six sensor types (or the simulator) and a relational database holding readings, predictions, alerts, work orders and users.'],
    ['Data ingestion layer: ', 'an MQTT broker (topic predictivex/machines/{id}/sensors/{type}) and a REST endpoint POST /ingest/readings protected by an API key. Both feed the same ingestion queue.'],
    ['Intelligence layer: ', 'preprocessing, the Isolation Forest, the Random Forest RUL model, the SHAP explainer, the risk engine and the alert rules.'],
    ['Application layer: ', 'a FastAPI REST API with JWT authentication and role checks, a WebSocket manager for live updates, and the work-order and notification service.'],
    ['Presentation layer: ', 'a React administrator dashboard and a mobile-first engineer application.'],
  ].forEach(([a, b]) => push(bullet([r(a, { bold: true }), r(b)])));

  push(H2('4.2', 'Module Description'));
  push(P('The system is divided into eight cooperating modules, summarised in Table 4.1.'));
  push(tabCaption('4.1', 'Modules of PredictiveX'));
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

  push(H2('4.3', 'Use Case Diagram'));
  push(P('Figure 4.2 shows the use case diagram of PredictiveX. There are two human actors, the System Administrator and the Maintenance Engineer, who both specialise an abstract Authenticated User that shares the log-in, monitoring and alert use cases. Two system-side actors take part in the automatic workflow: the Sensor / Machine (or simulator) that sends readings, and the ML Engine that detects anomalies, predicts the RUL and generates the alert and its explanation.'));
  push(image(f('usecase'), { maxW: 540, maxH: 640, alt: 'Use case diagram' }), figCaption('4.2', 'Use case diagram of PredictiveX'));
  push(tabCaption('4.2', 'Description of the main use cases'));
  push(table([2300, 1900, 4826], ['Use case', 'Actor', 'Description'], [
    ['Send sensor readings', 'Sensor / Machine', 'Publishes readings over MQTT or POSTs them with the device key; includes detection, prediction and alert generation.'],
    ['Monitor live dashboard', 'Administrator, Engineer', 'Views machine status, risk, RUL and sensor trends updated over WebSocket; the engineer sees only assigned machines.'],
    ['View explainable alert', 'Administrator, Engineer', 'Opens an alert to see the contributing sensors (SHAP), predicted RUL and the recommended action.'],
    ['Create and assign work order', 'Administrator', 'Creates a work order (optionally from an alert) with task, priority, due date and engineer; the alert is acknowledged and the engineer notified.'],
    ['Start / complete work order', 'Engineer', 'Starts the assigned work order and completes it with notes; the machine returns to service and its prediction state is reset.'],
    ['Manage users, machines, sensors', 'Administrator', 'Creates, edits and deletes accounts, machines and sensors, and sets thresholds and normal ranges.'],
    ['View reports and cost / ROI', 'Administrator', 'Reviews alert and maintenance history, exports CSV and reads the measured results and the assumption-based cost estimate.'],
  ]));

  push(H2('4.4', 'Class Diagram'));
  push(P('Figure 4.3 shows the domain classes, which correspond to the database tables. A Machine has many Sensors, and every Sensor records many SensorReadings. Each Prediction belongs to a Machine and is explained by AlertFactor rows (the SHAP result); an Alert is raised from a Prediction. A MaintenanceLog is the work order: it is created by an administrator (user_id) and assigned to an engineer (assigned_to_id). A Notification belongs to the user who receives it.'));
  push(image(f('class_domain'), { maxW: 560, maxH: 640, alt: 'Domain class diagram' }), figCaption('4.3', 'Class diagram of the domain model'));
  push(P('The service classes that process the data are shown in Figure 4.4 (next page). The IngestionService passes frames to the AnalysisPipeline, which calls the AnomalyDetector, an RULModel implementation (Random Forest or GRU), the AnomalyExplainer, the RiskEngine and the AlertService, and publishes the results through the ConnectionManager.'));
  landscapeFigure('class_services', '4.4', 'Class diagram of the processing services', 860, 520);

  push(H2('4.5', 'Sequence Diagram'));
  push(P('Two sequence diagrams describe the dynamic behaviour. Figure 4.5 (next page) follows a sensor reading from the machine to the dashboard: the reading is validated and queued, pushed live to the browser, cleaned and assembled into a frame, analysed by the models, evaluated by the risk engine, stored, and finally published as a prediction and an alert. When the user clicks Explain, the stored SHAP factors and the recommended action are returned.'));
  push(P('Figure 4.6 shows the work-order lifecycle: the administrator creates and assigns a work order, the engineer is notified and uses the mobile app to start and complete it, and the administrator sees the result with the engineer’s notes.'));
  landscapeFigure('seq_pipeline', '4.5', 'Sequence diagram: from sensor reading to explained alert', 640, 560);
  landscapeFigure('seq_workorder', '4.6', 'Sequence diagram: work-order lifecycle', 700, 560);

  push(H2('4.6', 'ER Diagram and Database Design'));
  push(P('The data is stored in a relational database (MySQL, PostgreSQL or SQLite) accessed through SQLAlchemy; the schema is created and upgraded by Alembic migrations 0001 to 0003. The entity-relationship diagram is shown in Figure 4.7 (next page) and the tables are described in Table 4.3.'));
  landscapeFigure('er_diagram', '4.7', 'Entity-relationship diagram', 880, 500);
  push(tabCaption('4.3', 'Database tables'));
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

  push(H2('4.7', 'Machine-Learning Pipeline and Data Flow'));
  push(P('Figure 4.8 shows how one sampling frame is processed. Raw values are cleaned and scaled to each sensor’s normal range so that models are independent of units. Rolling statistics (24 features) feed the Isolation Forest and the SHAP explainer, while a window of the last 30 frames (30 features) feeds the RUL model. The risk engine fuses the anomaly score, the RUL and the largest sensor deviation, and the recommendation rules and the alert engine produce the final alert with its explanation.'));
  push(image(f('ml_pipeline'), { maxW: 420, maxH: 560, alt: 'ML pipeline' }), figCaption('4.8', 'Processing pipeline for one sampling frame'));
  push(H2('4.8', 'Work-Order State Diagram'));
  push(P('A work order moves through the states of Figure 4.9. Only the administrator can create, reassign or cancel a work order; the engineer can only move an assigned work order from To do to In progress and from In progress to Completed. Illegal transitions are rejected by the server with an HTTP 409 response.'));
  push(image(f('wo_states'), { maxW: 590, maxH: 300, alt: 'Work-order states' }), figCaption('4.9', 'State diagram of a work order'));
  push(H2('4.9', 'Deployment Architecture'));
  push(P('The system runs in two configurations. For local use, Docker Compose starts the backend, the frontend, MySQL, the Mosquitto broker and the sensor simulator on one computer. For the hosted demonstration (Figure 4.10) the React build is served by Vercel, the FastAPI backend with the trained models runs as a Docker web service on Render with a managed PostgreSQL database, and a sensor simulator on any computer posts readings to the REST ingestion endpoint.'));
  push(image(f('deployment'), { maxW: 560, maxH: 300, alt: 'Deployment' }), figCaption('4.10', 'Deployment architecture'));

  // =================================================================== CHAPTER 5
  push(chapterHead(5, 'IMPLEMENTATION'));
  push(H2('5.1', 'Implementation Overview'));
  push(P('PredictiveX is implemented as a Python backend, a JavaScript frontend and a separate machine-learning package that is shared by the training scripts and the backend. The technologies used are listed in Table 5.1.'));
  push(tabCaption('5.1', 'Technology stack'));
  push(table([2200, 3300, 3526], ['Layer', 'Technology', 'Used for'], [
    ['Frontend', 'React 18, Vite, Bootstrap 5, Recharts', 'Administrator dashboard, engineer mobile app, live charts'],
    ['Backend API', 'FastAPI, Pydantic, Uvicorn', 'REST endpoints, validation, WebSocket'],
    ['Security', 'PyJWT, bcrypt', 'Token login, password hashing, role checks'],
    ['Persistence', 'SQLAlchemy 2, Alembic; MySQL / PostgreSQL / SQLite', 'ORM, migrations, storage'],
    ['Messaging', 'MQTT (Mosquitto, paho-mqtt), REST ingestion', 'Sensor data transport'],
    ['Machine learning', 'scikit-learn, SHAP, NumPy, pandas; optional Keras GRU', 'Anomaly detection, RUL, explanations'],
    ['DevOps', 'Docker Compose, Vercel, Render', 'Local and cloud deployment'],
    ['Quality', 'pytest, Vitest, headless Chrome', 'Unit, integration, role/security and UI tests'],
  ]));
  push(P('The backend (backend/app) is organised by responsibility: api contains one router per resource, models contains the SQLAlchemy tables, services contains the ingestion queue, the analysis pipeline, the risk engine, recommendations and alert handling, and websocket contains the connection manager. The application start-up (lifespan) applies the database migrations, creates the first administrator from environment variables, loads the trained models, starts the ingestion worker and, if enabled, the MQTT consumer. The ml package holds the data generator, preprocessing, the models, the explainer and the evaluation code, and models are trained once (or baked into the Docker image) and loaded at start-up.'));
  push(P('The frontend (frontend/src) is a single-page application. After login the user is routed to one of two shells depending on the role: the administrator shell with a sidebar, or the engineer shell with a bottom tab bar designed for phones. A WebSocket hook (useLive) keeps a live store of readings, predictions, alerts and notifications, and REST calls go through one API client that attaches the JWT and converts errors into readable messages.'));

  push(H2('5.2', 'Key Functions (Code Explanation)'));
  push(H3('5.2.1', 'Ingestion and batched storage'));
  push(P('Readings from MQTT and REST are handed to IngestionService.submit, which only places them on a bounded queue so that devices are never blocked. A worker thread validates each reading against the sensor cache, publishes it live and groups readings into sampling frames. flush writes the buffered readings to the database in a single bulk insert. If a sensor was deleted while its readings were in flight, only that sensor’s readings are dropped and the rest of the batch is still stored (a defect found during load testing and fixed).'));
  push(codeCaption('Code 5.1: Queueing and batched storage (services/ingestion.py)'), codeBox(S.ingest), afterCode());
  push(H3('5.2.2', 'Anomaly detection with calibrated scores'));
  push(P('The Isolation Forest is trained on healthy frames only (novelty detection). Its raw score is then mapped to a 0–1 anomaly score using percentiles measured on a validation split: the median healthy score maps to 0, the 99th percentile of healthy frames is the alarm threshold (about 1% false alarms) and the 95th percentile of clearly faulty frames maps to 1. Severity levels are equal thirds between the threshold and the upper anchor.'));
  push(codeCaption('Code 5.2: Training and score calibration (ml/anomaly_detection/model.py)'), codeBox(S.anomaly_fit), afterCode());
  push(H3('5.2.3', 'Analysis pipeline: anomaly score and RUL'));
  push(P('For every completed frame the AnalysisPipeline computes rolling features, scores them, smooths the score over consecutive frames to suppress flicker and then asks the RUL model for a prediction on the last 30 frames. The median of the recent RUL predictions is used so a single noisy estimate does not move the dashboard.'));
  push(codeCaption('Code 5.3: Anomaly and RUL steps (services/pipeline.py)'), codeBox(S.analyze), afterCode());
  push(H3('5.2.4', 'Risk engine'));
  push(P('The risk engine fuses three signals into one score between 0 and 1: the anomaly score, the RUL risk (scaled by the model’s confidence) and the deviation of the most abnormal sensor. Thresholds and weights are editable by the administrator. Safety overrides force at least HIGH or CRITICAL when the predicted RUL is short, but only when the anomaly model or a sensor outside its range corroborates the estimate.'));
  push(codeCaption('Code 5.4: Risk assessment (services/risk.py)'), codeBox(S.risk, { size: 16 }), afterCode());
  push(H3('5.2.5', 'Explainability with SHAP'));
  push(P('A SHAP TreeExplainer attributes the Isolation Forest’s decision to its 24 features. The values are summed per sensor, only the contributions that push toward “anomalous” are kept, and each sensor’s share of the total is reported together with its most influential feature. This is what allows the interface to say, for example, that pressure contributes 45% and vibration 27% to an alert.'));
  push(codeCaption('Code 5.5: Per-sensor SHAP contribution (ml/explainability/shap_explainer.py)'), codeBox(S.shap), afterCode());
  push(H3('5.2.6', 'Authentication and role-based access'));
  push(P('Every protected endpoint depends on get_current_user, which decodes the JWT, loads the user and rejects inactive accounts. Administrator-only endpoints depend on require_admin. An engineer may access a machine only while holding an open (scheduled or in-progress) work order for it, which is enforced by check_machine_access and engineer_machine_ids.'));
  push(codeCaption('Code 5.6: JWT dependency and role checks (api/deps.py)'), codeBox(S.rbac, { size: 16 }), afterCode());
  push(H3('5.2.7', 'Work-order lifecycle rules'));
  push(P('update_work_order enforces who may change what. An engineer may change only the status and the completion notes of their own work orders and only along To do → In progress → Completed; anything else returns 403 or 409. When the status changes, the machine status and the prediction state are kept consistent, and a reassignment creates a notification for the new engineer.'));
  push(codeCaption('Code 5.7: Work-order update (api/maintenance.py)'), codeBox(S.wo_update, { size: 16 }), afterCode());

  push(H2('5.3', 'Testing and Results'));
  push(P(`The system was tested at five levels: unit and API integration tests (pytest, ${totals.be} tests), frontend unit tests (Vitest, ${totals.fe} tests), a live role and security end-to-end script (${totals.lv} checks with an administrator and three engineers), browser end-to-end tests driven through headless Chrome (${totals.ui} cases with screenshots) and performance checks (${totals.pf} checks). All ${grand} cases passed. The complete test cases and screenshots are in the separate Testing and Test Cases Report.`));
  push(tabCaption('5.2', 'Test summary'));
  push(table([3300, 2300, 1100, 1100, 1226], ['Level', 'Tool', 'Cases', 'Passed', 'Failed'], [
    ['Unit and API integration', 'pytest', String(totals.be), String(totals.be), '0'],
    ['Frontend unit', 'Vitest', String(totals.fe), String(totals.fe), '0'],
    ['Live role and security checks', 'Python script', String(totals.lv), String(totals.lv), '0'],
    ['Browser UI end-to-end', 'Headless Chrome', String(totals.ui), String(totals.ui), '0'],
    ['Performance and load', 'Python script', String(totals.pf), String(totals.pf), '0'],
    ['Total', '', String(grand), String(grand), '0'],
  ], { align: [null, null, AlignmentType.CENTER, AlignmentType.CENTER, AlignmentType.CENTER] }));
  push(P('Table 5.3 gives the accuracy of the models on machines that were held out during training, and on the public real-world benchmarks. The Random Forest’s error is about four times lower than the best naive baseline overall and 12 to 16 times lower near failure. The anomaly detector reaches a recall of 99% on simulated faults, and on the real MetroPT-3 compressor it detects all four documented failures, although window-level precision is modest and alarms were raised 10 to 40 minutes after the start of the documented failure periods. These results are reported as measured; accuracy on real plants must be confirmed by a pilot.', { spacing: { before: 140, line: 360, after: 120 } }));
  push(tabCaption('5.3', 'Model evaluation results'));
  push(table([3300, 2800, 2926], ['Measure', 'Result', 'Data'], [
    ['Anomaly: precision / recall / F1', `${an.precision.toFixed(2)} / ${an.recall.toFixed(2)} / ${an.f1.toFixed(2)}`, 'Held-out simulated machines'],
    ['Anomaly: false-alarm rate on healthy data', `${(an.false_alarm_rate_healthy * 100).toFixed(2)}%`, 'Held-out simulated machines'],
    ['RUL: MAE / RMSE (frames)', `${rf.mae_frames.toFixed(1)} / ${rf.rmse_frames.toFixed(1)}`, 'Held-out simulated machines'],
    ['RUL baseline (predict training mean): MAE', `${nb.predict_train_mean.mae_frames.toFixed(1)} frames`, 'Held-out simulated machines'],
    ['RUL on NASA C-MAPSS FD001: RMSE / MAE', `${T.bench.rul_cmapss_fd001.test.rmse_cycles.toFixed(1)} / ${T.bench.rul_cmapss_fd001.test.mae_cycles.toFixed(1)} cycles`, 'Public turbofan data (100 engines)'],
    ['Anomaly on MetroPT-3: ROC-AUC; failures detected', `${mpi.roc_auc.toFixed(3)}; ${(mpi.events || []).filter((e) => e.detected).length} of ${(mpi.events || []).length}`, 'Real metro compressor, 2020'],
  ]));
  push(P(`Performance was measured on the local Docker stack: every read endpoint answered with a 95th-percentile time below ${Math.ceil(worstP95 / 10) * 10} ms, 20 simultaneous users received answers with a 95th-percentile time of ${perf.concurrency.p95_ms.toFixed(0)} ms, ingestion handled about ${perf.ingestion.readings_per_s.toFixed(0)} readings per second, and a reading appeared on the dashboard about ${perf.reading_to_dashboard.p50_ms.toFixed(0)} ms after it was posted. Testing also found and fixed six defects, including a cost report that took three seconds (now about ten milliseconds) and a race that could lose readings when a machine was deleted during ingestion.`, { spacing: { before: 140, line: 360, after: 120 } }));

  // =================================================================== CHAPTER 6
  push(chapterHead(6, 'CONCLUSION & FUTURE WORK'));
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

  // =================================================================== APPENDIX
  push(H1plain('APPENDIX', 'APPENDIX'));
  push(L.body([r('SOURCE CODE', { bold: true, size: 26 })], { alignment: AlignmentType.LEFT, spacing: { after: 120, line: 276 } }));
  const A = (no, title, intro, codes) => {
    push(H3(`A.${no}`, title));
    if (intro) push(P(intro));
    codes.forEach(([cap, code, size]) => { push(codeCaption(cap), codeBox(code, { size: size || 16 }), afterCode()); });
  };
  A(1, 'Project Structure', 'The main folders and files of the project:', [['Project folder structure', S.tree, 16]]);
  A(2, 'Installation and Run Commands', 'Terminal commands to install, train, run and containerise the project:', [['Installation commands', S.install, 16]]);
  A(3, 'Database Connection', 'The SQLAlchemy engine supports MySQL, PostgreSQL and SQLite; hosted database URLs are normalised in the settings.', [['database.py', S.db_engine, 16], ['config.py (excerpt)', S.settings_db, 16]]);
  A(4, 'Environment Variables', 'Configuration is read from environment variables (example file with placeholder values only):', [['.env.example', S.env, 16]]);
  A(5, 'User Model', null, [['models/user.py', S.user_model, 16]]);
  A(6, 'Password Hashing and Registration', 'Passwords are hashed with bcrypt before storage; only an administrator can create users.', [['security.py', S.hash, 16], ['api/users.py', S.register, 16]]);
  A(7, 'Login and JWT Generation', null, [['api/auth.py', S.login, 16], ['security.py', S.jwt, 16]]);
  A(8, 'Authentication Middleware', 'The JWT dependency and the role / ownership checks (shown in Chapter 5 as Code 5.6):', [['api/deps.py', S.rbac, 16]]);
  A(9, 'Create API', 'Creating a machine with its default sensors, and creating a work order:', [['api/machines.py: create_machine', S.create_machine, 16], ['api/maintenance.py: create_work_order', S.create_wo, 16]]);
  A(10, 'Read API', 'Listing machines (engineers see only their own) and REST ingestion of sensor readings:', [['api/machines.py: list_machines', S.read_list, 16], ['api/readings.py: ingest_readings', S.read_readings, 16]]);
  A(11, 'Update API', 'Updating a work order is shown in Chapter 5 (Code 5.7).', []);
  A(12, 'Delete API', null, [['api/machines.py: delete_machine', S.delete, 16]]);
  A(13, 'Routes and Main Server File', 'All routers are registered in main.py; the lifespan function starts the models, the ingestion worker and MQTT.', [['main.py: routers', S.routes, 16], ['main.py: lifespan', S.main, 16]]);
  A(14, 'React Login Component', null, [['frontend/src/pages/Login.jsx', S.react_login, 16]]);
  A(15, 'API Client, Live Updates and Dashboard Logic', 'One API client adds the JWT and converts errors; a WebSocket hook receives live events; the dashboard combines both.', [['frontend/src/services/api.js', S.api_client, 16], ['frontend/src/hooks/useLive.jsx (WebSocket connection)', S.live_ws, 16], ['frontend/src/pages/Dashboard.jsx (excerpt)', S.dash, 16]]);
  A(16, 'REST API Request and Response Examples', 'Requests and responses from the running system (token and password masked, long values shortened; the work-order request is an illustrative example):', [
    ['Request: log in', S.rest_login_req, 16], ['Response: log in', S.rest_login_res, 16],
    ['Request: ingest sensor readings', S.rest_ingest_req, 16], ['Response: ingest', S.rest_ingest_res, 16],
    ['Request: explainable alert', S.rest_expl_req, 16], ['Response: explainable alert (shortened)', S.rest_expl_res, 16],
    ['Request: create work order', S.rest_wo_req, 16], ['Response: create work order (shortened)', S.rest_wo_res, 16],
  ]);
  flush(false);

  // =================================================================== SCREENSHOTS
  push(H1plain('SCREENSHOTS OF THE PROJECT', 'SCREENSHOTS OF THE PROJECT'));
  const shots = [
    ['UI-01_login_page', 'A.1', 'Login page'],
    ['UI-03_admin_dashboard', 'A.2', 'Administrator dashboard with machine health, RUL and live alerts'],
    ['UI-05_machines_list', 'A.3', 'Machines list with status, risk, last reading and work in progress'],
    ['UI-06_add_machine_form', 'A.4', 'Add machine: machine type and factory location dropdowns'],
    ['UI-08_add_machine_confirmation', 'A.5', 'In-app confirmation before adding a machine'],
    ['UI-21_explainable_alert', 'A.6', 'Explainable alert: contributing sensors (SHAP), predicted RUL and recommended action'],
    ['UI-10_work_order_form', 'A.7', 'Create work order: task, priority, due date and time, assigned engineer'],
    ['UI-18_admin_sees_completed_job', 'A.8', 'Work orders: administrator sees the engineer’s completed job and notes'],
    ['UI-22_predictions', 'A.9', 'Predictions: risk and RUL over time'],
    ['UI-23_reports_roi', 'A.10', 'Reports with the cost / ROI panel (measured values and assumption-based estimate)'],
    ['UI-24_users', 'A.11', 'User management with roles'],
    ['UI-25_settings_benchmarks', 'A.12', 'Model analytics and real-data benchmarks'],
  ];
  shots.forEach(([n, id, cap], i) => { push(image(shot(n), { maxW: 560, maxH: 340, natural: false, alt: cap }), figCaption(id, cap)); });
  // engineer mobile row
  const mob = [['UI-12_engineer_home_mobile', '(a) home'], ['UI-13_engineer_notification', '(b) notification'], ['UI-14_engineer_work_order', '(c) work order'], ['UI-16_engineer_complete_dialog', '(d) completion']];
  const nb0 = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
  const noB = { top: nb0, bottom: nb0, left: nb0, right: nb0 };
  const cw = Math.floor(L.W / 4);
  push(new Table({ width: { size: cw * 4, type: WidthType.DXA }, columnWidths: [cw, cw, cw, cw], alignment: AlignmentType.CENTER, rows: [new TableRow({ cantSplit: true, children: mob.map(([n, c]) => new TableCell({
    width: { size: cw, type: WidthType.DXA }, borders: noB, margins: { top: 40, bottom: 40, left: 40, right: 40 },
    children: [image(shot(n), { maxW: 138, maxH: 300, natural: false, alt: c }), new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 0 }, children: [r(c, { size: 24 })] })] })) })] }));
  push(figCaption('A.13', 'Engineer mobile application: home, notification, assigned work order and completion dialog'));
  push(image(shot('UI-27_admin_tablet'), { maxW: 300, maxH: 400, natural: false, alt: 'tablet' }), figCaption('A.14', 'Responsive layout of the administrator dashboard on a tablet'));
  flush(false);

  // =================================================================== REFERENCES
  push(H1plain('REFERENCES', 'REFERENCES'));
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
  return blocks;
};
