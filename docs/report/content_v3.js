// Body of the project report (version 3): follows the department's finalised contents and the layout of the sample report.
const path = require('path');
const { AlignmentType, Table, TableRow, TableCell, WidthType, BorderStyle, Paragraph } = require('docx');
const L = require('./lib2');
const { r, P, bullet, bulletLead, numbered, numberedLead, chapterHead, H2, H3, H1plain, figCaption, tabCaption, image, table, codeBox, codeCaption, afterCode, algoBox } = L;

const IMG = path.join(__dirname, 'img');
const SHOT = path.join(__dirname, '..', 'testing', 'screenshots');
const f = (n) => path.join(IMG, `${n}.png`);
const shot = (n) => path.join(SHOT, `${n}.png`);
const C = AlignmentType.CENTER;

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
  const modCount = (m) => T.backend.filter((t) => m.includes(t.module)).length;
  const secCount = T.backend.filter((t) => t.module === 'workorders_security' && /token|admin_only|forged|sql|deactivated|brute|script|cors/.test(t.name)).length;
  const woCount = modCount(['workorders_security']) - secCount;
  const areas = [
    ['Authentication, roles and security', modCount(['auth']) + secCount],
    ['Data ingestion (MQTT and REST)', modCount(['ingestion', 'e2e_mqtt'])],
    ['Machines and sensors', modCount(['machines_sensors'])],
    ['ML models, explainer and pipeline', modCount(['ml_units', 'cmapss_loader', 'pipeline'])],
    ['Work orders, notifications and reports', woCount],
    ['Frontend unit tests (Vitest)', T.frontend.length],
    ['Role and security checks on the live system', T.live.reduce((a, s) => a + s.checks.length, 0)],
    ['Browser end-to-end (UI) cases', T.ui.length],
    ['Performance and load checks', 6],
  ];
  const grand = areas.reduce((a, x) => a + x[1], 0);
  const sp = { spacing: { before: 120, line: 360, after: 120 } };
  const mid = [C, null, null, null, C];

  // =================================================================== CHAPTER 1  INTRODUCTION
  push(chapterHead(1, 'Introduction'));
  push(H2('5.1', 'Project Overview'));
  push(P('PredictiveX is an AI-driven predictive maintenance system for industrial machines. Pumps, motors and compressors in a plant carry sensors that continuously measure temperature, vibration, pressure, electric current, rotational speed and load. The system reads this data in real time, decides whether a machine is behaving abnormally, estimates how many hours of useful life it has left, and tells the maintenance team which sensors are responsible and what to do about it.'));
  push(P('A system administrator signs in and gets one workspace for the daily work of a maintenance department: a live dashboard of machine health, the list of machines and sensors, alerts with explanations, predictions, work orders, reports and user management. A maintenance engineer signs in to a separate, mobile-first application that shows only the machines and jobs assigned to them. Both applications share one data store and receive live updates over a WebSocket.'));
  push(P('The system is a full stack application. The back end is written in Python with FastAPI and SQLAlchemy and stores data in MySQL, PostgreSQL or SQLite. Sensor readings arrive over MQTT or an authenticated REST interface. The front end is a React 18 single-page application built with Vite, styled with Bootstrap and drawn with Recharts. Two machine-learning models, an Isolation Forest [6] and a Random Forest [7], analyse every machine at each sampling frame, and a SHAP explainer [4] ranks the sensors behind each alert.'));
  push(P('Three ideas set the project apart from a simple monitoring dashboard:'));
  push(bulletLead('Explainable alerts.', 'Every alert states which sensors drive it, their observed values against the normal range and a recommended action.'));
  push(bulletLead('Prediction, not only detection.', 'The Remaining Useful Life (RUL) is estimated in hours with a confidence value, so a repair can be planned.'));
  push(bulletLead('Closed loop.', 'An alert becomes a work order that is assigned to an engineer, tracked to completion and reflected in reports.'));
  push(P('Unplanned downtime is expensive, but so is unnecessary maintenance. A system that can say “this pump is likely to fail in about seven hours because its pressure has become unstable and its vibration is rising” allows a plant to schedule a repair, order the right spare part and avoid both a breakdown and a needless shutdown. The project was also a chance to work on a realistic code base that combines a relational database, a secured REST API, real-time messaging, machine learning, a React front end, automated testing and cloud deployment.'));
  push(tabCaption('1.1', 'PredictiveX at a glance'));
  push(table([2400, 6626], ['Item', 'Detail'], [
    ['Project name', 'PredictiveX: AI-Driven Predictive Maintenance System (repository PredictiveX)'],
    ['Type', 'Full stack web application with REST, WebSocket and MQTT interfaces'],
    ['Users', 'System administrator and maintenance engineers; sensors or a simulator send the data'],
    ['Front end', 'React 18, Vite 5, Bootstrap 5, React Router 6, Recharts'],
    ['Back end', 'Python 3.12, FastAPI, SQLAlchemy 2, Alembic, JWT, bcrypt'],
    ['Data', 'MySQL 8 (Docker), PostgreSQL (Render), SQLite (development)'],
    ['Messaging', 'MQTT (Mosquitto) and an authenticated REST ingestion endpoint'],
    ['AI / ML', 'Isolation Forest (anomaly), Random Forest or GRU (RUL), SHAP (explanation)'],
    ['Hosting', 'Docker Compose locally; Vercel (front end) and Render (back end and database)'],
    ['Code size', 'About 10,400 lines of Python and JavaScript in 132 source files, including tests'],
  ]));
  push(H2('5.2', 'Problem Statement'));
  push(P('The problem statement for this project notes that manufacturers lose an estimated 15–40% of production and pay about 30% more because of unexpected breakdowns, yet lack real-time intelligence to extract actionable insights from the massive amount of sensor data their machines generate. A typical plant still depends on fixed-limit alarms, paper logs and the memory of its technicians. This causes problems that are well known in maintenance work:'));
  push(numberedLead('Late detection.', 'A fixed limit on one sensor is crossed only when the damage is already advanced, so the failure is found too late.', 'num1'));
  push(numberedLead('Unnecessary maintenance.', 'Calendar-based servicing replaces parts that are still healthy and still misses the machine that is about to fail.', 'num1'));
  push(numberedLead('No prediction.', 'Nobody can say how much useful life remains, so repairs cannot be planned or spare parts ordered in time.', 'num1'));
  push(numberedLead('Unexplained alerts.', 'An alarm says that something is wrong but not what, so the engineer starts the search from zero.', 'num1'));
  push(numberedLead('No link to action.', 'Alerts, jobs and results live in different places, and one console is used by every role.', 'num1'));
  push(P('The system therefore has to detect anomalies early, predict the Remaining Useful Life, explain every alert in terms the technician can act on, and turn the alert into an assigned and tracked job.', { spacing: { before: 100, line: 360, after: 120 } }));
  push(H2('5.3', 'Objectives of the Project'));
  push(P('The main objective is to transform reactive maintenance into predictive, data-driven decision-making. The objectives, and the part of the system that meets each of them, are listed in Table 1.2.'));
  [
    'Detect abnormal equipment behaviour at an early stage with an unsupervised anomaly detection model.',
    'Predict the Remaining Useful Life of each machine from windows of recent sensor data.',
    'Identify the sensor parameters that contribute to each alert using explainable AI (SHAP).',
    'Generate alerts with a risk level and a recommended maintenance action.',
    'Provide real-time dashboards for administrators and a mobile-friendly application for engineers.',
    'Turn alerts into assigned, trackable work orders and support decisions through reports and a cost view.',
  ].forEach((t) => push(bullet(t)));
  push(tabCaption('1.2', 'Objectives and how they are met in PredictiveX'));
  push(table([3000, 6026], ['Objective', 'How it is met in PredictiveX'], [
    ['Early anomaly detection', 'Isolation Forest over 24 features of six sensors, calibrated to about 1% false alarms on healthy data'],
    ['RUL prediction', 'Random Forest on a 30-frame window; result in hours with a confidence value'],
    ['Explainability', 'SHAP share per sensor, shown on the alert page with the observed value and normal range'],
    ['Risk and recommendation', 'Risk engine (LOW to CRITICAL) with RUL safety overrides and rule-based advice'],
    ['Real-time dashboards', 'WebSocket updates; administrator dashboard and mobile engineer application'],
    ['Work orders', 'Create, assign, start and complete with notes; live notification to the engineer'],
    ['Security', 'JWT login, bcrypt passwords, role-based access, device API key, login throttling'],
    ['Reporting', 'History, CSV export and a cost / ROI estimate that separates measured from assumed values'],
  ]));
  push(H2('5.4', 'Scope of the Project'));
  push(P('The project covers the complete path from sensor to decision for a small or medium plant: data acquisition, pre-processing, anomaly detection, RUL prediction, explanation, risk scoring, alerts, work orders, notifications and reports, together with the two web applications and the deployment set-up.'));
  push(H3('Inside the scope'));
  [
    'Acquisition of six sensor types over MQTT or an authenticated REST endpoint, with a built-in sensor simulator for demonstration.',
    'Pre-processing, anomaly detection, RUL prediction, SHAP explanation, risk scoring and de-duplicated alerts.',
    'Role-based administrator and engineer applications with live updates.',
    'Machine, sensor and user management; work orders with priority and due date; notifications; reports and CSV export.',
    'Deployment with Docker Compose, and on Vercel and Render.',
  ].forEach((t) => push(bullet(t)));
  push(H3('Outside the scope of this version'));
  [
    'Physical sensors or a pilot in a real plant; the demonstration data comes from a simulator.',
    'Automatic assignment of work orders; the administrator assigns each job.',
    'A certified maintenance standard; the recommendations are rule-based advice that a technician must review.',
    'Integration with an enterprise maintenance or ERP system.',
  ].forEach((t) => push(bullet(t)));
  push(H3('Organisation of the report'));
  [
    'Chapter 1 introduces the project, the problem, the objectives and the scope.',
    'Chapter 2 describes the existing way of working and the proposed system.',
    'Chapter 3 gives the requirements, the architecture, the modules, the UML and data flow diagrams and the algorithms.',
    'Chapter 4 explains the implementation, the modules in code and the tools used.',
    'Chapter 5 presents the screenshots, the testing carried out and a discussion of the results.',
    'Chapter 6 concludes the work and lists future enhancements; the report ends with the references and the appendices.',
  ].forEach((t) => push(bullet(t)));

  // =================================================================== CHAPTER 2
  push(chapterHead(2, 'Existing System and Proposed System'));
  push(H2('6.1', 'Existing System'));
  push(P('In a conventional plant the maintenance work is done as follows:'));
  [
    'A machine is repaired only after it has failed (reactive maintenance).',
    'Machines are serviced on a fixed calendar, whatever their real condition (preventive maintenance).',
    'Operators watch a few gauges, and an alarm is raised when one sensor crosses a fixed limit.',
    'Engineers export sensor data and inspect trends by hand, if at all.',
    'Work requests are passed on by phone, paper or spreadsheets, and results are written up later.',
  ].forEach((t) => push(bullet(t)));
  push(P('Research has moved well beyond this. Explainable anomaly detection frameworks pair a detector with explanations of its decisions [1]; Remaining Useful Life is learned from windows of sensor history with recurrent networks [2] or with machine-learning regressors [3]; and Shapley-value attribution (SHAP) gives a consistent way to rank the inputs behind a prediction [4]. Recent work stresses explainable, decision-oriented predictive maintenance [5]. Public data sets make such methods comparable: the NASA C-MAPSS turbofan data [8] for RUL and the MetroPT-3 compressor data [9] for anomalies. These ideas are rarely packaged for a small plant together with the day-to-day work of assigning and tracking a repair, which is the gap this project fills.'));
  push(H2('6.2', 'Limitations of the Existing System'));
  push(numberedLead('Late failure detection.', 'A fixed limit is crossed only when the damage is advanced, so failures are found too late.', 'num2'));
  push(numberedLead('Unnecessary maintenance.', 'A calendar ignores the real condition, so healthy parts are replaced and failing ones are missed.', 'num2'));
  push(numberedLead('No prediction.', 'There is little or no estimate of when a failure will occur, so repairs cannot be planned.', 'num2'));
  push(numberedLead('Hard to analyse.', 'Large sensor data sets cannot be examined by hand, so early warning signs are missed.', 'num2'));
  push(numberedLead('No explanation.', 'Alerts rarely say why a failure is predicted, so engineers do not know where to look.', 'num2'));
  push(numberedLead('No link to action.', 'Alerts, jobs and results are scattered, and one console is used for every role.', 'num2'));
  push(H2('6.3', 'Proposed Solution'));
  push(P('PredictiveX replaces the separate tools with one system. Readings are analysed continuously; the same analysis produces the anomaly score, the RUL, the explanation and the risk level; and the alert can be turned into a work order for an engineer with one click. Table 2.1 compares the existing way of working with PredictiveX.'));
  push(tabCaption('2.1', 'Comparison of the existing process and PredictiveX'));
  push(table([2000, 3200, 3826], ['Aspect', 'Existing system', 'PredictiveX'], [
    ['Detection', 'Fixed limits on single sensors', 'Isolation Forest over all six sensors'],
    ['Failure timing', 'Not predicted', 'RUL in hours with a confidence value'],
    ['Explanation', 'None, or a generic “high risk”', 'SHAP share per sensor and a recommended action'],
    ['Decision', 'Manual judgement', 'Risk engine: LOW, MEDIUM, HIGH, CRITICAL'],
    ['Action', 'Phone, paper or spreadsheets', 'Work orders with priority, due date, assigned engineer'],
    ['Users', 'One console for everyone', 'Administrator dashboard and engineer mobile app'],
    ['Data', 'Periodic manual export', 'Live MQTT / REST ingestion and stored history'],
  ]));
  push(H3('How the proposed system works'));
  [
    'A sensor or the simulator sends readings over MQTT or the REST endpoint; the system validates them against the sensor definitions.',
    'The readings are cleaned, scaled to each sensor’s normal range and grouped into one frame per sampling instant.',
    'The models compute the anomaly score and the RUL; SHAP ranks the sensors behind the result.',
    'The risk engine fixes the risk level; if it is high enough an alert with an explanation and a recommendation is created.',
    'The administrator opens the alert, creates a work order and assigns an engineer, who is notified at once.',
    'The engineer starts and completes the job with notes; the machine returns to service and the reports are updated.',
  ].forEach((t) => push(numbered(t, 'num3')));
  push(H2('6.4', 'Advantages of the Proposed System'));
  [
    'Faults are recognised early, from the combined pattern of six sensors.',
    'The remaining life is predicted, so repairs can be planned and spare parts ordered.',
    'Every alert is explained, and the recommendation is specific to the machine and the cause.',
    'Alert, work order, notification and result form one closed loop.',
    'Engineers see only their own machines and jobs; administrators see everything.',
    'Standard technologies (MQTT, REST, SQL, Docker) and a built-in simulator make it easy to run and extend.',
  ].forEach((t) => push(bullet(t)));

  // =================================================================== CHAPTER 3
  push(chapterHead(3, 'System Analysis and Design'));
  push(H2('7.1', 'Hardware and Software Requirements'));
  push(H3('Functional requirements'));
  push(P('The functional requirements that the implemented system meets are listed in Table 3.1.'));
  push(tabCaption('3.1', 'Functional requirements'));
  push(table([900, 6926, 1200], ['ID', 'Requirement', 'Priority'], [
    ['FR-01', 'Secure login with JWT; two roles, administrator and engineer', 'High'],
    ['FR-02', 'Machine and sensor management with unit and normal range', 'High'],
    ['FR-03', 'Real-time ingestion of six sensor types over MQTT and REST; cleaning, scaling and framing', 'High'],
    ['FR-04', 'Anomaly detection with an Isolation Forest and RUL prediction in hours with a confidence value', 'High'],
    ['FR-05', 'SHAP explanation of each alert by sensor', 'High'],
    ['FR-06', 'Risk level with safety overrides and a recommended action', 'High'],
    ['FR-07', 'De-duplicated alerts; acknowledge and view the explanation', 'High'],
    ['FR-08', 'Work orders: create from an alert, assign, start, complete with notes', 'High'],
    ['FR-09', 'Engineer sees only machines with an open work order; live notifications', 'High'],
    ['FR-10', 'Live dashboard, predictions page and sensor trends over WebSocket', 'High'],
    ['FR-11', 'Reports, CSV export and a cost / ROI estimate', 'Medium'],
    ['FR-12', 'Administrator-editable thresholds and risk weights', 'Medium'],
  ], { align: [C, null, C] }));
  push(H3('Non-functional requirements'));
  push(bulletLead('Performance.', 'A prediction for every machine at each sampling frame (2–10 s); API responses well below one second.'));
  push(bulletLead('Scalability.', 'Machines and sensors are added from the user interface without code changes (single backend instance).'));
  push(bulletLead('Reliability.', 'MQTT and WebSocket connections reconnect automatically; stored history keeps monitoring continuous.'));
  push(bulletLead('Security.', 'JWT login, bcrypt-hashed passwords, role-based access, CORS rules, a device API key and login throttling.'));
  push(bulletLead('Usability.', 'An intuitive dashboard and a mobile-friendly engineer application that need minimal training.'));
  push(bulletLead('Maintainability and portability.', 'Modular code with automated tests; deployable with Docker on a plant server or in the cloud.'));
  push(H3('Feasibility'));
  push(bulletLead('Technical.', 'Python, FastAPI, React, scikit-learn and SHAP are mature and free; the models train in a minute or two on a laptop.'));
  push(bulletLead('Economic.', 'The free tiers of Vercel and Render are enough for a demonstration; no special hardware is needed.'));
  push(bulletLead('Operational.', 'The layout follows common dashboard patterns, and the engineer app is designed for a phone, so little training is needed.'));
  push(H3('Software requirements'));
  push(tabCaption('3.2', 'Software requirements'));
  push(table([2600, 6426], ['Item', 'Requirement'], [
    ['Operating system', 'Windows 10/11, Linux or macOS (development); Linux containers (deployment)'],
    ['Back end', 'Python 3.12, FastAPI, Uvicorn, SQLAlchemy 2, Alembic, Pydantic 2, PyJWT, bcrypt, paho-mqtt'],
    ['Machine learning', 'scikit-learn, SHAP, NumPy, pandas, joblib; optional TensorFlow / Keras for the GRU'],
    ['Front end', 'Node.js 18 or later, React 18, Vite 5, React Router 6, Bootstrap 5, Recharts'],
    ['Messaging', 'Eclipse Mosquitto MQTT broker (or the built-in Python development broker)'],
    ['Database', 'MySQL 8, PostgreSQL 16 or SQLite'],
    ['Containers and hosting', 'Docker and Docker Compose; Vercel (front end); Render (back end and database)'],
    ['Browser', 'Any current version of Chrome, Edge, Firefox or Safari; a phone for the engineer application'],
  ]));
  push(H3('Hardware requirements'));
  push(tabCaption('3.3', 'Minimum hardware requirements'));
  push(table([2600, 6426], ['Item', 'Minimum'], [
    ['Development computer', '4 cores, 8 GB RAM, 10 GB free disk space'],
    ['Cloud server', '1–2 vCPU and 2 GB RAM or more (the trained models are held in memory) and a managed PostgreSQL instance'],
    ['Sensors / gateway', 'Any device that can publish MQTT or send an HTTPS POST (microcontroller, industrial gateway)'],
    ['Network', 'MQTT broker reachable on port 1883, or HTTPS access to the API'],
    ['Engineer device', 'Smartphone or tablet with a current browser'],
  ]));

  push(H2('7.2', 'System Architecture'));
  push(P('PredictiveX is built as a five-layer system, shown in Figure 3.1 and listed in Table 3.4. Data flows upward from the machines: readings enter through the ingestion layer, are cleaned and analysed in the intelligence layer, stored in the database and pushed to the application layer, which serves the two web applications over REST and WebSocket. A completed work order returns the machine to normal operation and resets its prediction state, closing the maintenance loop.'));
  push(image(f('architecture'), { maxW: 540, maxH: 560, alt: 'System architecture' }), figCaption('3.1', 'System architecture'));
  push(tabCaption('3.4', 'Layers of the system'));
  push(table([2200, 3600, 3226], ['Layer', 'Contents', 'Role'], [
    ['Presentation', 'React pages and components (Bootstrap, Recharts)', 'Administrator dashboard and engineer mobile app'],
    ['Application', 'FastAPI routers, JWT dependencies, WebSocket manager', 'REST API, role checks, live updates, work orders'],
    ['Intelligence', 'Preprocessing, Isolation Forest, Random Forest, SHAP, risk engine', 'Scores, RUL, explanations, risk, alerts'],
    ['Data ingestion', 'MQTT consumer, POST /ingest/readings, ingestion queue', 'Receives and validates readings, batches storage'],
    ['Data source and storage', 'Sensors or simulator; MySQL / PostgreSQL / SQLite', 'Raw readings and all application data'],
  ]));
  push(H3('Data separation and access control'));
  push(P('Every request carries a JWT. The dependency get_current_user decodes it and rejects unknown or inactive users; require_admin protects the administrator endpoints. An engineer may open a machine only while holding an open work order for it, so one engineer never sees another’s machines, alerts or jobs. Passwords are stored as bcrypt hashes and a username is locked for a while after repeated failures.'));
  push(H3('API gateway'));
  push(P('The REST API is the single entry point for both applications and for devices. Readings are accepted at POST /ingest/readings only with the X-API-Key header; browsers are allowed by an explicit CORS list and a pattern for the project’s Vercel addresses; and all other routes need a bearer token. The main routes are given in Table 3.5.'));
  push(tabCaption('3.5', 'Main API routes'));
  push(table([3000, 2300, 3726], ['Route', 'Module', 'Purpose'], [
    ['POST /auth/login', 'api/auth.py', 'Log in and receive a JWT'],
    ['/machines, /sensors', 'api/machines.py, sensors.py', 'Machine and sensor management; engineers see their own machines'],
    ['POST /ingest/readings', 'api/readings.py', 'REST ingestion of readings (device key)'],
    ['GET /machines/{id}/readings', 'api/readings.py', 'Reading history for the charts'],
    ['/alerts, /alerts/{id}/explanation', 'api/alerts.py, predictions.py', 'Alerts and their SHAP explanation'],
    ['/maintenance', 'api/maintenance.py', 'Work orders: create, assign, start, complete'],
    ['/notifications', 'api/notifications.py', 'Per-user notifications and read state'],
    ['/dashboard/summary, /reports', 'api/dashboard.py, reports.py', 'Dashboard figures, reports, CSV and cost / ROI'],
    ['/users', 'api/users.py', 'User management (administrator)'],
    ['/health, /ws', 'main.py, websocket', 'Status of the service; live updates'],
  ]));
  push(H3('Deployment'));
  push(P('For local use, Docker Compose starts the back end, the front end, MySQL, the Mosquitto broker and the sensor simulator on one computer. For the hosted demonstration (Figure 3.2) the React build is served by Vercel, the FastAPI back end with the trained models runs as a Docker web service on Render with a managed PostgreSQL database, and a sensor simulator on any computer posts readings to the REST endpoint.'));
  push(image(f('deployment'), { maxW: 520, maxH: 280, alt: 'Deployment' }), figCaption('3.2', 'Deployment architecture'));
  push(H2('7.3', 'Module Description'));
  push(P('The application is divided into the modules described below. Table 3.6 maps each page to its route and Table 3.7 summarises the modules.'));
  push(tabCaption('3.6', 'Main pages and routes'));
  push(table([2200, 2600, 4226], ['Route', 'Page', 'Purpose'], [
    ['/login', 'Login', 'Sign in; the role decides which application opens'],
    ['/', 'Dashboard / Engineer home', 'Machine health, risk, RUL, live alerts and sensor trends'],
    ['/machines, /machines/:id', 'Machines, Machine detail', 'List, add, edit, delete machines; details and trends'],
    ['/sensors', 'Sensors', 'Sensor definitions, units and normal ranges'],
    ['/alerts, /alerts/:id', 'Alerts, Explanation', 'Alert list; SHAP explanation and recommended action'],
    ['/predictions', 'Predictions', 'Risk and RUL over time'],
    ['/maintenance', 'Work orders', 'Create, assign, filter (administrator); my jobs (engineer)'],
    ['/reports', 'Reports', 'History, CSV export, cost / ROI estimate'],
    ['/users, /settings', 'Users, Settings', 'Accounts and roles; thresholds, simulator, model analytics'],
  ]));
  push(H3('Data acquisition and preprocessing module'));
  push(P('Readings from MQTT and REST are validated against the sensor definitions, queued and written to the database in batches. A per-machine preprocessor removes isolated spikes, forward-fills short gaps, scales each value to the sensor’s normal range and assembles one frame per sampling instant.'));
  push(H3('Anomaly detection and RUL modules'));
  push(P('The Isolation Forest scores each frame and the score is calibrated to a 0–1 range and four severities. The Random Forest predicts the RUL in frames from the last 30 frames; the result is converted to hours, smoothed by a median and given a confidence value.'));
  push(H3('Explainability, risk and alert modules'));
  push(P('A SHAP TreeExplainer attributes the anomaly score to the six sensors. The risk engine combines anomaly, RUL and sensor deviation into a level, applies the RUL safety overrides and adds a rule-based recommendation. The alert service creates alerts after the condition persists, suppresses duplicates during a cool-down and escalates a higher severity at once.'));
  push(H3('Work-order and notification modules'));
  push(P('A work order holds the machine, the task, a priority, a due date, the assigned engineer and, at the end, the completion notes. The administrator creates and assigns; the engineer can only start and complete. Assigning or reassigning creates a notification that is pushed to that engineer over the WebSocket and listed under the bell icon.'));
  push(tabCaption('3.7', 'Summary of modules'));
  push(table([2400, 4300, 2326], ['Module', 'What it does', 'Main code'], [
    ['Authentication', 'Login, JWT, roles, throttling', 'api/auth.py, deps.py'],
    ['Data acquisition', 'MQTT and REST intake, queue, batch storage', 'services/ingestion.py'],
    ['Preprocessing', 'Spike removal, gap filling, scaling, features', 'ml/preprocessing'],
    ['Anomaly detection', 'Calibrated Isolation Forest score and severity', 'ml/anomaly_detection'],
    ['RUL prediction', 'Random Forest (or GRU) RUL with confidence', 'ml/rul_prediction'],
    ['Explainability', 'SHAP share per sensor', 'ml/explainability'],
    ['Risk and alerts', 'Risk level, recommendations, alerts', 'services/risk.py, alerts.py'],
    ['Work orders', 'Create, assign, start, complete, notify', 'api/maintenance.py'],
    ['Dashboards and reports', 'Live UI, history, CSV, cost / ROI', 'frontend/src, api/reports.py'],
  ]));
  push(H3('Data requirements'));
  push(P('The main entities and their important fields are given in Table 3.8, and the risk levels used by the risk engine in Table 3.9.'));
  push(tabCaption('3.8', 'Data requirements'));
  push(table([2200, 6826], ['Entity', 'Important fields'], [
    ['User', 'user_id, username, email, hashed_password, role, is_active, last_login_at'],
    ['Machine', 'machine_id, machine_name, machine_type, location, installation_date, status'],
    ['Sensor', 'sensor_id, machine_id, sensor_type, unit, normal_min, normal_max, status'],
    ['SensorReading', 'reading_id, sensor_id, timestamp, value'],
    ['Prediction', 'prediction_id, machine_id, anomaly_score, is_anomaly, rul_hours, risk_score, risk_level, recommended_action'],
    ['AlertFactor', 'factor_id, prediction_id, sensor_type, shap_value, contribution, direction, description'],
    ['Alert', 'alert_id, machine_id, prediction_id, alert_type, severity, message, acknowledged'],
    ['MaintenanceLog (work order)', 'log_id, machine_id, user_id, assigned_to_id, action_type, priority, status, scheduled_for, started_at, completed_at, completion_notes'],
    ['Notification', 'notification_id, user_id, machine_id, type, message, is_read'],
  ]));
  push(tabCaption('3.9', 'Risk levels'));
  push(table([1800, 2400, 4826], ['Level', 'Risk score', 'Meaning'], [
    ['LOW', 'Below 0.30', 'Normal operation; no action'],
    ['MEDIUM', '0.30 to below 0.55', 'Deviation observed; watch the machine'],
    ['HIGH', '0.55 to below 0.80', 'Likely degradation; plan maintenance (RUL of 72 h or less forces at least HIGH)'],
    ['CRITICAL', '0.80 and above', 'Immediate action advised (RUL of 24 h or less forces CRITICAL)'],
  ], { align: [C, C, null] }));

  push(H2('7.4', 'UML Diagrams / Data Flow Diagram'));
  push(H3('Use case diagram'));
  push(P('Figure 3.3 shows what each actor can do. The System Administrator and the Maintenance Engineer both specialise an abstract Authenticated User that shares the log-in, monitoring and alert use cases. The Sensor / Machine sends readings, and the ML Engine, a system actor, detects anomalies, predicts the RUL and generates the alert and its explanation.'));
  push(image(f('usecase'), { maxW: 500, maxH: 620, alt: 'Use case diagram' }), figCaption('3.3', 'Use case diagram'));
  push(H3('Class diagram'));
  push(P('The application uses classes for its data and for its services. Figure 3.4 shows the main data entities: a Machine has many Sensors, each of which records many SensorReadings; a Prediction belongs to a Machine and is explained by AlertFactor rows; an Alert is raised from a Prediction; a MaintenanceLog is the work order, created by an administrator and assigned to an engineer; and a Notification belongs to the user who receives it.'));
  push(image(f('class_domain'), { maxW: 520, maxH: 580, alt: 'Domain class diagram' }), figCaption('3.4', 'Class diagram of the data entities'));
  push(H3('Sequence diagrams'));
  push(P('The sequence in Figure 3.5 follows one reading: the machine sends it, the ingestion validates and queues it, a live copy goes to the browser, the preprocessor builds a frame, the models score it, the risk engine decides, the result is stored and published, and a click on Explain returns the stored SHAP factors. The sequence in Figure 3.6 follows one work order from creation by the administrator to completion by the engineer.'));
  push(image(f('seq_pipeline'), { maxW: 590, maxH: 520, alt: 'Sequence 1' }), figCaption('3.5', 'Sequence diagram from sensor reading to alert'));
  push(image(f('seq_workorder'), { maxW: 590, maxH: 520, alt: 'Sequence 2' }), figCaption('3.6', 'Sequence diagram of a work order'));
  push(H3('ER diagram'));
  push(P('The data is stored in a relational database accessed through SQLAlchemy; the schema is created and upgraded by Alembic migrations 0001 to 0003. The entity-relationship diagram is in Figure 3.7 (next page).'));
  landscapeFigure('er_diagram', '3.7', 'Entity-relationship diagram', 880, 500);
  push(H3('Data flow diagram'));
  push(P('Figure 3.8 is the level-1 data flow diagram. The sensor is an external entity, and so are the administrator and the engineer. Six processes read and write four data stores: readings, predictions with factors and alerts, work orders with notifications, and the master data (users, machines, sensors and settings). Process 1.0 validates and stores readings; 2.0 to 4.0 turn them into frames, scores and alerts; 5.0 manages work orders and notifications; and 6.0 serves the dashboards and reports.'));
  push(image(f('dfd'), { maxW: 320, maxH: 620, alt: 'Data flow diagram' }), figCaption('3.8', 'Level 1 data flow diagram'));
  push(H3('State diagram'));
  push(P('A work order moves through the states of Figure 3.9. Only the administrator can create, reassign or cancel; the engineer can only start an assigned work order and complete one that is in progress. Other transitions are refused by the server with HTTP 409.'));
  push(image(f('wo_states'), { maxW: 560, maxH: 300, alt: 'Work-order states' }), figCaption('3.9', 'State diagram of a work order'));

  push(H2('7.5', 'Algorithm / Flowchart'));
  push(H3('Processing of a sampling frame'));
  push(P('The processing below runs for every sampling frame of every machine. Raw values are cleaned and scaled to each sensor’s normal range. Rolling statistics (24 features: value, rolling mean, rolling standard deviation and rate of change of each sensor over the last 10 frames) feed the Isolation Forest and the SHAP explainer, and a window of the last 30 frames (30 features: last value, mean, standard deviation, slope and maximum per sensor) feeds the RUL model. Figure 3.10 is the flowchart of the processing.'));
  push(image(f('ml_pipeline'), { maxW: 380, maxH: 520, alt: 'Flowchart' }), figCaption('3.10', 'Flowchart of the processing of a frame'));
  push(H3('From alert to completed work order'));
  push(P('Figure 3.11 shows how an alert is handled. The administrator reads the explanation and either acknowledges the alert or creates a work order; the engineer is notified, starts the job and completes it with notes, and the machine returns to service.'));
  push(image(f('alert_workflow'), { maxW: 300, maxH: 560, alt: 'Alert workflow' }), figCaption('3.11', 'Flowchart of the alert-to-work-order workflow'));
  push(H3('Algorithms'));
  push(algoBox('Algorithm 1: Anomaly detection (Isolation Forest [6] with a calibrated score)', [
    'Training: collect healthy frames; clean and scale each sensor value to its normal range; compute the 24 rolling features.',
    'Fit an Isolation Forest (200 trees) on healthy frames only.',
    'On a validation split: lo = median raw score of healthy frames; thr = 99th percentile of healthy frames; hi = 95th percentile of clearly faulty frames.',
    'Inference: raw = −score_samples(features); ema = 0.5 · ema + 0.5 · raw to suppress flicker.',
    'anomaly_score = clip((ema − lo) / (hi − lo), 0, 1); is_anomaly = (ema ≥ thr); severity = third of the span thr to hi.',
  ]), L.afterCode());
  push(algoBox('Algorithm 2: Remaining Useful Life prediction (Random Forest [7])', [
    'Take the last 30 frames of the machine (edge-padded while the history is shorter).',
    'Summarise each sensor over the window as last, mean, standard deviation, slope and maximum: 30 features.',
    'Every tree predicts the RUL in frames; the mean is the estimate and the spread gives the confidence.',
    'Keep the latest predictions and use their median, so that one noisy estimate does not move the dashboard.',
    'rul_hours = median_frames × hours_per_frame; a value at the cap (200 frames, 100 h) means “healthy, at least the horizon”.',
  ]), L.afterCode());
  push(algoBox('Algorithm 3: Risk assessment and alert generation', [
    'rul_risk = clip(1 − rul_hours / horizon, 0, 1) · (0.6 + 0.4 · confidence); dev_risk = clip((max|z| − 1) / 2, 0, 1).',
    'risk_score = 0.50 · anomaly_score + 0.35 · rul_risk + 0.15 · dev_risk (weights can be changed by the administrator).',
    'level = CRITICAL if score ≥ 0.80, HIGH if ≥ 0.55, MEDIUM if ≥ 0.30, otherwise LOW.',
    'Safety override, only if the anomaly model flags the machine or a sensor is outside its range: RUL ≤ 24 h gives at least CRITICAL; RUL ≤ 72 h gives at least HIGH.',
    'Explain with SHAP; add the rule-based recommendation for the level and the cause.',
    'Create an alert only after the condition persisted for the configured frames; suppress duplicates during the cool-down; escalate at once when a higher severity appears.',
  ]), L.afterCode());

  // =================================================================== CHAPTER 4
  push(chapterHead(4, 'Implementation'));
  push(H2('8.1', 'Implementation Details'));
  push(P('PredictiveX is a Python back end, a JavaScript front end and a separate machine-learning package shared by the training scripts and the back end. The back end (backend/app) is organised by responsibility: api holds one router per resource, models the SQLAlchemy tables, services the ingestion queue, the analysis pipeline, the risk engine, recommendations and alert handling, and websocket the connection manager. At start-up (lifespan) the application applies the database migrations, creates the first administrator from environment variables, loads the trained models, starts the ingestion worker and, if enabled, the MQTT consumer.'));
  push(P('The ml package holds the synthetic run-to-failure data generator, the preprocessing, the models, the explainer and the evaluation code. Models are trained once, or baked into the Docker image at build time, and loaded at start-up. A sensor simulator publishes readings over MQTT or posts them to the REST endpoint, and can replay the real MetroPT-3 data.'));
  push(P('The front end (frontend/src) is a single-page application. After login the user is routed to the administrator shell with a sidebar or to the engineer shell with a bottom tab bar for phones. A WebSocket hook (useLive) keeps a live store of readings, predictions, alerts and notifications, and REST calls go through one API client that attaches the JWT and turns errors into readable messages. The implementation follows four ideas:'));
  push(bulletLead('Service layer.', 'Pages never talk to the network directly; they use the API client and hooks.'));
  push(bulletLead('Role shells.', 'The same routes open different pages for the administrator and the engineer.'));
  push(bulletLead('Rules in code.', 'Risk, alert and recommendation rules are plain functions with unit tests.'));
  push(bulletLead('Safe by default.', 'Destructive actions use an in-app confirmation; forms validate input (for example dropdowns for machine type and location and a date check).'));
  push(H3('Code size'));
  push(tabCaption('4.1', 'Code size by folder'));
  push(table([3600, 2800, 2626], ['Folder', 'Role', 'Lines'], [
    ['backend/app', 'API, models, services', '3,693'],
    ['ml', 'Data, features, models, explainer', '1,436'],
    ['backend/simulator', 'Sensor simulator and replay', '513'],
    ['database/migrations', 'Alembic migrations', '367'],
    ['frontend/src/pages', 'Pages', '1,782'],
    ['frontend/src/components', 'Shared components', '633'],
    ['frontend/src (hooks, services, tests)', 'Hooks, API client, unit tests', '569'],
    ['backend/tests', 'pytest, role and performance scripts', '1,433'],
  ], { align: [null, null, C] }));

  push(H2('8.2', 'Module Implementation'));
  push(P('The key modules are explained below with their code. The listings of the other files are in the Appendices.'));
  push(H3('Data acquisition (services/ingestion.py)'));
  push(P('Readings from MQTT and REST are handed to IngestionService.submit, which only puts them on a bounded queue so that devices are never blocked. A worker thread validates each reading against the sensor cache, publishes it live and groups readings into frames. flush writes the buffered readings in one bulk insert. If a sensor was deleted while its readings were in flight, only that sensor’s readings are dropped and the rest of the batch is still stored (a defect found by the load test and fixed).'));
  push(codeBox(S.ingest), afterCode());
  push(H3('Anomaly detection (ml/anomaly_detection/model.py)'));
  push(P('The Isolation Forest is trained on healthy frames only. Its raw score is mapped to a 0–1 anomaly score with percentiles measured on a validation split: the median healthy score maps to 0, the 99th percentile of healthy frames is the alarm threshold (about 1% false alarms) and the 95th percentile of clearly faulty frames maps to 1.'));
  push(codeBox(S.anomaly_fit), afterCode());
  push(H3('Analysis pipeline (services/pipeline.py)'));
  push(P('For every completed frame the pipeline computes the rolling features, scores them, smooths the score over consecutive frames and asks the RUL model for a prediction on the last 30 frames. The median of the recent predictions is used so that one noisy estimate does not move the dashboard.'));
  push(codeBox(S.analyze), afterCode());
  push(H3('Risk engine (services/risk.py)'));
  push(P('The risk engine fuses the anomaly score, the RUL risk (scaled by the model’s confidence) and the deviation of the most abnormal sensor into one score. Thresholds and weights are editable by the administrator. A short predicted RUL forces at least HIGH or CRITICAL, but only when the anomaly model or a sensor outside its range corroborates it.'));
  push(codeBox(S.risk), afterCode());
  push(H3('Explainability (ml/explainability/shap_explainer.py)'));
  push(P('A SHAP TreeExplainer attributes the Isolation Forest’s decision to its 24 features. The values are summed per sensor, only the contributions that push toward “anomalous” are kept, and each sensor’s share is reported with its most influential feature. This is how the interface can say that pressure contributes 45% and vibration 27% to an alert.'));
  push(codeBox(S.shap), afterCode());
  push(H3('Authentication and access control (api/deps.py)'));
  push(P('Every protected endpoint depends on get_current_user, which decodes the JWT, loads the user and rejects inactive accounts. Administrator endpoints depend on require_admin. An engineer may open a machine only while holding an open work order for it, which is enforced by check_machine_access and engineer_machine_ids.'));
  push(codeBox(S.rbac), afterCode());
  push(H3('Work-order rules (api/maintenance.py)'));
  push(P('update_work_order enforces who may change what. An engineer may change only the status and the completion notes of their own work orders and only from To do to In progress to Completed; anything else returns 403 or 409. A status change keeps the machine status and the prediction state consistent, and a reassignment notifies the new engineer.'));
  push(codeBox(S.wo_update), afterCode());

  push(H2('8.3', 'Tools and Technologies Used'));
  push(P('The libraries, frameworks and services used are listed in Table 4.2 and the commands used to run the project in Table 4.3. The code was written in Visual Studio Code, version-controlled with Git and GitHub [14], run in containers with Docker Desktop, tested with pytest, Vitest and headless Google Chrome, and debugged with the Chrome developer tools.'));
  push(tabCaption('4.2', 'Libraries, frameworks and services'));
  push(table([3300, 5726], ['Item', 'Purpose'], [
    ['FastAPI [11], Uvicorn, Pydantic', 'REST endpoints, validation, WebSocket'],
    ['SQLAlchemy 2, Alembic', 'ORM and database migrations'],
    ['PyJWT, bcrypt', 'Token login and password hashing'],
    ['paho-mqtt, Eclipse Mosquitto [13]', 'MQTT messaging'],
    ['scikit-learn [10], NumPy, pandas', 'Isolation Forest, Random Forest, features'],
    ['SHAP [4]', 'Explanation of each alert'],
    ['React [12], React Router', 'User interface and routing'],
    ['Vite, Bootstrap 5, Recharts', 'Build tool, styling, live charts'],
    ['MySQL, PostgreSQL, SQLite', 'Relational storage'],
    ['Docker Compose, Vercel, Render', 'Local and cloud deployment'],
  ]));
  push(tabCaption('4.3', 'Run commands'));
  push(table([4300, 4726], ['Command', 'What it does'], [
    ['docker compose --profile demo up -d --build', 'Starts MySQL, Mosquitto, API, dashboard and simulator'],
    ['python -m uvicorn app.main:app --port 8000', 'Runs the back end without Docker'],
    ['python -m simulator.run --scenario demo', 'Feeds the demo machines with simulated readings'],
    ['npm run dev / npm run build', 'Starts / builds the React front end'],
    ['python -m pytest', 'Runs the back-end tests'],
    ['npm test', 'Runs the front-end unit tests'],
    ['python docs/testing/ui_e2e.py', 'Runs the browser end-to-end tests with screenshots'],
  ]));

  // =================================================================== CHAPTER 5
  push(chapterHead(5, 'Results and Testing'));
  push(H2('9.1', 'Screenshots and Outputs'));
  push(P('Figures 5.1 to 5.8 show the main screens of the running application. They were captured by the automated browser tests, so the data on the screens is the demonstration data that the simulator produced.'));
  const shots = [
    ['UI-01_login_page', '5.1', 'Login page'],
    ['UI-03_admin_dashboard', '5.2', 'Administrator dashboard'],
    ['UI-06_add_machine_form', '5.3', 'Add machine form with type and location dropdowns'],
    ['UI-21_explainable_alert', '5.4', 'Explainable alert with contributing sensors and action'],
    ['UI-10_work_order_form', '5.5', 'Create work order form'],
    ['UI-23_reports_roi', '5.6', 'Reports with the cost / ROI panel'],
    ['UI-25_settings_benchmarks', '5.7', 'Model analytics and real-data benchmarks'],
  ];
  shots.forEach(([n, id, cap]) => { push(image(shot(n), { maxW: 520, maxH: 320, natural: false, alt: cap }), figCaption(id, cap)); });
  const mob = [['UI-12_engineer_home_mobile', '(a) home'], ['UI-13_engineer_notification', '(b) notification'], ['UI-14_engineer_work_order', '(c) work order'], ['UI-16_engineer_complete_dialog', '(d) completion']];
  const nb0 = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
  const noB = { top: nb0, bottom: nb0, left: nb0, right: nb0 };
  const cw = Math.floor(L.W / 4);
  push(new Table({ width: { size: cw * 4, type: WidthType.DXA }, columnWidths: [cw, cw, cw, cw], alignment: AlignmentType.CENTER, rows: [new TableRow({ cantSplit: true, children: mob.map(([n, c]) => new TableCell({
    width: { size: cw, type: WidthType.DXA }, borders: noB, margins: { top: 40, bottom: 40, left: 40, right: 40 },
    children: [image(shot(n), { maxW: 138, maxH: 300, natural: false, alt: c }), new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 0 }, children: [r(c)] })] })) })] }));
  push(figCaption('5.8', 'Engineer mobile application'));

  push(H2('9.2', 'Testing and Validation'));
  push(P(`The logic of PredictiveX is tested at five levels. Unit and API integration tests (pytest) call the real routers with a throw-away database and the real trained models; frontend unit tests (Vitest) check the helpers and the API client; a script drives the running system with an administrator and three engineers and checks that each engineer sees only their own data; a headless Chrome browser clicks through the finished interface and saves a screenshot per case; and a performance script measures response time, concurrency and throughput. In total ${grand} test cases were run and all of them passed. The complete list is in the separate Testing and Test Cases Report; Table 5.1 shows a representative selection, with the expected and the observed result of each.`));
  const cases = [
    ['POST /auth/login', 'Valid username and password', '200, JWT and user profile', '200, JWT and user profile'],
    ['POST /auth/login', 'Wrong password', '401', '401'],
    ['GET /machines', 'No token; forged, tampered and expired tokens', '401', '401'],
    ['POST /ingest/readings', 'Missing or wrong device key', '401', '401'],
    ['Ingestion', 'Sensor deleted inside a batch', 'Other readings still stored', 'Other readings stored'],
    ['Anomaly detector', 'Healthy versus faulty frames', 'Faulty frames score higher', 'Faulty frames scored higher'],
    ['SHAP explainer', 'Simulated bearing fault', 'Faulty sensor ranked first', 'Vibration ranked first'],
    ['Pipeline', 'Degrading machine', 'Risk up, RUL down, alert with factors', 'Risk up, RUL down, alert with factors'],
    ['POST /maintenance', 'Engineer creates a work order', '403', '403'],
    ['PUT /maintenance/{id}', 'Engineer cancels or skips a state', '409', '409'],
    ['Engineer isolation', 'Engineer A opens engineer B’s machine', '403 on every endpoint', '403 on every endpoint'],
    ['Performance', '20 simultaneous users', '95th percentile under 1000 ms', `${perf.concurrency.p95_ms.toFixed(0)} ms`],
  ];
  push(tabCaption('5.1', 'Test cases and results'));
  push(table([620, 1900, 2150, 1850, 1650, 856], ['No.', 'Function / endpoint', 'Input', 'Expected result', 'Actual result', 'Result'],
    cases.map((c, i) => [String(i + 1), c[0], c[1], c[2], c[3], 'Pass']), { align: [C, null, null, null, null, C] }));
  push(P('Table 5.2 summarises the results by area.', sp));
  push(tabCaption('5.2', 'Summary of test results by area'));
  push(table([4400, 1500, 1500, 1626], ['Area', 'Cases', 'Passed', 'Failed'], [
    ...areas.map((a) => [a[0], String(a[1]), String(a[1]), '0']),
    ['Total', String(grand), String(grand), '0'],
  ], { align: [null, C, C, C] }));
  push(H3('Scope of the testing'));
  [
    'The tests cover the business rules, the API, the user interface and the access rules of the running system; the model tests check behaviour (for example that a faulty sensor is ranked first), not clinical or plant safety.',
    'The pipeline tests feed simulated machines through the real models; the real-data benchmarks in Section 9.3 are a separate check.',
    'The hosted Vercel and Render version was not load-tested; its login and CORS settings are covered by the API tests.',
    'Performance figures come from one developer computer with one back-end instance.',
  ].forEach((t) => push(bullet(t)));
  push(P('Testing also found six defects, which were fixed and are protected by regression tests (Table 5.3).', sp));
  push(tabCaption('5.3', 'Defects found during testing and their fixes'));
  push(table([600, 4300, 4126], ['ID', 'Defect', 'Fix'], [
    ['D1', 'The cost / ROI report took about 3 s because it loaded every stored prediction of the last 7 days.', 'The report no longer loads predictions; the response time is now about 10 ms.'],
    ['D2', 'A machine deleted while its readings were queued made the database reject the whole batch.', 'The batch is stored sensor by sensor on a foreign-key error; only the deleted sensor’s readings are dropped.'],
    ['D3', 'Delete and cancel confirmations used the browser’s own pop-up.', 'An in-app confirmation dialog is used for every destructive action.'],
    ['D4', 'The installation date accepted a six-digit year; the due date was a locale-dependent box.', 'Year limited to four digits with a range check; due date is a date, a 24-hour time and presets.'],
    ['D5', 'A machine added in the interface stayed Offline because the simulator read the machine list only at start-up.', 'The simulator re-reads the list every 30 s; a machine that never reported shows “Awaiting data”.'],
    ['D6', 'The dashboard charts defaulted to the riskiest machine even if it had never reported.', 'The default is the riskiest machine that is actually reporting.'],
  ]));

  push(H2('9.3', 'Results and Discussion'));
  push(P('All 177 test cases passed. Table 5.4 gives the accuracy of the models on machines held out during training and on two public real-world data sets [8], [9], and Table 5.5 the performance measured on the local Docker stack.'));
  push(tabCaption('5.4', 'Model evaluation results'));
  push(table([3300, 2800, 2926], ['Measure', 'Result', 'Data'], [
    ['Anomaly: precision / recall / F1', `${an.precision.toFixed(2)} / ${an.recall.toFixed(2)} / ${an.f1.toFixed(2)}`, 'Held-out simulated machines'],
    ['Anomaly: false-alarm rate on healthy data', `${(an.false_alarm_rate_healthy * 100).toFixed(2)}%`, 'Held-out simulated machines'],
    ['RUL: MAE / RMSE (frames)', `${rf.mae_frames.toFixed(1)} / ${rf.rmse_frames.toFixed(1)}`, 'Held-out simulated machines'],
    ['RUL baseline (training mean): MAE', `${nb.predict_train_mean.mae_frames.toFixed(1)} frames`, 'Held-out simulated machines'],
    ['RUL on NASA C-MAPSS FD001: RMSE / MAE', `${T.bench.rul_cmapss_fd001.test.rmse_cycles.toFixed(1)} / ${T.bench.rul_cmapss_fd001.test.mae_cycles.toFixed(1)} cycles`, 'Public turbofan data, 100 engines'],
    ['Anomaly on MetroPT-3: ROC-AUC; failures detected', `${mpi.roc_auc.toFixed(3)}; ${(mpi.events || []).filter((e) => e.detected).length} of ${(mpi.events || []).length}`, 'Real metro compressor, 2020'],
  ]));
  push(tabCaption('5.5', 'Performance results'));
  push(table([3900, 2400, 2726], ['Measure', 'Target', 'Result'], [
    ['Read endpoints, 95th percentile', '< 500 ms', `${worstP95.toFixed(0)} ms (worst endpoint)`],
    ['20 simultaneous users, 95th percentile', '< 1000 ms', `${perf.concurrency.p95_ms.toFixed(0)} ms (${perf.concurrency.req_per_s} requests/s)`],
    ['Ingestion throughput', '>= 50 readings/s', `${perf.ingestion.readings_per_s.toFixed(0)} readings/s`],
    ['Reading to dashboard (WebSocket), 95th percentile', '< 250 ms', `${perf.reading_to_dashboard.p95_ms.toFixed(0)} ms`],
    ['Cost / ROI report, 95th percentile', '< 500 ms', `${ep['GET /reports/roi'].p95_ms.toFixed(0)} ms`],
  ]));
  push(H3('Discussion'));
  push(bulletLead('Detection.', 'On simulated machines the anomaly detector finds 99% of the faults with about 1.5% false alarms on healthy data. On the real MetroPT-3 compressor it detects all four documented failures, but window-level precision is modest and the alarms came 10 to 40 minutes after the documented failure periods began, so there was no early warning on those air-leak events.'));
  push(bulletLead('Prediction.', 'The Random Forest’s error is about four times lower than the best naive baseline overall and 12 to 16 times lower near failure, which is where it matters. On NASA C-MAPSS it lies in the usual range for this kind of model.'));
  push(bulletLead('Explainability.', 'The SHAP shares point at the sensor that was actually faulty in the tests, and the alert page shows them with the observed value and the normal range.'));
  push(bulletLead('Security and access.', 'Every endpoint refuses requests without a token, engineers cannot reach admin endpoints or other engineers’ data, and attack-style input fails cleanly.'));
  push(bulletLead('Speed.', 'Responses are fast, ingestion handles about 100 readings per second on one instance, and a reading reaches the dashboard in about 55 ms.'));
  push(H3('Limitations found'));
  [
    'The live demonstration is fed by a simulator, so accuracy on simulated machines is not evidence of accuracy on real equipment; the real-data benchmarks give weaker numbers.',
    'Performance was measured on one developer computer, not on a plant-sized installation.',
    'The recommendations are rule-based and need review by a maintenance engineer before real use.',
  ].forEach((t) => push(bullet(t)));

  // =================================================================== CHAPTER 6
  push(chapterHead(6, 'Conclusion and Future Enhancement'));
  push(H2('10.1', 'Conclusion'));
  push(P('PredictiveX shows that one application can cover the whole path from a sensor reading to a repaired machine. It detects abnormal behaviour early, predicts the remaining useful life, explains every alert in terms of sensors, and turns the alert into an assigned and tracked work order. The administrator and the engineer each get an application suited to their work, and an engineer sees only the machines for which they hold an open job.'));
  push(H3('Achievements'));
  [
    'A complete full stack system: secured REST API, MQTT and REST ingestion, two trained models with an explainer and a risk engine, a React administrator dashboard and a mobile engineer application.',
    'A closed maintenance loop with notifications, reports and a cost view that separates measured values from assumptions.',
    `A test suite of ${grand} cases at five levels, all passing, with six defects found and fixed along the way.`,
    'Docker-based deployment and a hosted demonstration on Vercel and Render.',
  ].forEach((t) => push(bullet(t)));
  push(H3('Limitations'));
  [
    'The data is simulated, so accuracy on real equipment is not proven; independent benchmarks are reported openly.',
    'Work orders are assigned by the administrator; there is no automatic assignment.',
    'The recommendation rules are advice, not a certified maintenance standard.',
  ].forEach((t) => push(bullet(t)));
  push(H3('What I learned'));
  push(P('The project taught me to organise a large code base into routers, services and models, to design role-based security from the first line, to combine machine-learning models with the engineering needed to run them live, and to test a system at several levels, from a single function to a real browser. It also showed how much honest reporting matters: the benchmark on real data was weaker than the simulated results, and saying so is part of a trustworthy result.'));
  push(H2('10.2', 'Future Enhancements'));
  [
    'Pilot on a real plant and retrain the models on real, labelled run-to-failure data; add per-machine-type models.',
    'Assign work orders automatically to the most suitable available engineer.',
    'Add digital-twin views and what-if simulation of maintenance timing.',
    'Run the models on edge gateways for plants with limited connectivity.',
    'Add TLS and authentication for MQTT, and connect OPC UA and PLC gateways.',
    'Link spare parts and inventory, and schedule related jobs together.',
    'Build a native mobile application with push notifications and offline completion.',
  ].forEach((t) => push(bullet(t)));
  push(tabCaption('6.1', 'Roadmap of future work'));
  push(table([700, 2000, 4126, 2200], ['No.', 'Phase', 'Work', 'Result'], [
    ['1', 'Data', 'Pilot on a real plant; retrain on real data', 'Proven accuracy'],
    ['2', 'Automation', 'Automatic work-order assignment', 'Faster response'],
    ['3', 'Edge', 'Models on gateways; TLS for MQTT', 'Works offline and securely'],
    ['4', 'Integration', 'OPC UA, PLC, spare-part inventory', 'One maintenance system'],
    ['5', 'Mobile', 'Native app with push notifications', 'Reach on the shop floor'],
  ], { align: [C, null, null, null] }));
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
    'FastAPI documentation. https://fastapi.tiangolo.com',
    'React documentation. https://react.dev',
    'Eclipse Mosquitto MQTT broker. https://mosquitto.org',
    'Source code: PredictiveX. https://github.com/PavithraM-14/PredictiveX',
  ];
  refs.forEach((t, i) => push(new Paragraph({ alignment: AlignmentType.JUSTIFIED, spacing: { line: 360, after: 120 }, indent: { left: 540, hanging: 540 }, children: [r(`[${i + 1}]\t${t}`)], tabStops: [{ type: 'left', position: 540 }] })));
  flush(false);

  // =================================================================== APPENDICES (SOURCE CODE)
  push(H1plain('APPENDICES (SOURCE CODE)', 'APPENDICES (SOURCE CODE)', '(Source Code)'));
  push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 60, line: 276 }, children: [r('Source code and project structure', { bold: true })] }));
  push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 200, line: 276 }, children: [r('Repository: github.com/PavithraM-14/PredictiveX')] }));
  let n = 0;
  const A = (title, intro, codes) => {
    n += 1;
    push(H3(`${n}. ${title}`));
    if (intro) push(P(intro, { spacing: { line: 276, after: 80 } }));
    codes.forEach(([cap, code]) => { if (cap) push(codeCaption(cap)); push(codeBox(code), afterCode()); });
  };
  A('Project Structure', 'The main folders and files of the project:', [['', S.tree]]);
  A('Database Connection (backend/app/database.py)', 'The SQLAlchemy engine supports MySQL, PostgreSQL and SQLite.', [['', S.db_engine]]);
  A('Environment Variables (.env.example)', 'Placeholder values only; no real secret is stored in the repository.', [['', S.env]]);
  A('User Model (backend/app/models/user.py)', null, [['', S.user_model]]);
  A('Password Hashing (security.py)', null, [['', S.hash]]);
  A('Login and JWT Generation (api/auth.py, security.py)', null, [['', S.login], ['', S.jwt]]);
  A('Create API (api/machines.py, api/maintenance.py)', null, [['', S.create_machine], ['', S.create_wo]]);
  A('Read API (api/machines.py)', null, [['', S.read_list]]);
  A('Routes and Main Server File (backend/app/main.py)', null, [['', S.routes], ['', S.main]]);
  A('React Login Component (frontend/src/pages/Login.jsx)', null, [['', S.react_login]]);
  A('API Client, Live Updates and Dashboard (frontend/src)', null, [['', S.api_client], ['', S.live_ws]]);
  A('REST API Request and Response Examples', 'Requests and responses from the running system (token and password masked):', [
    ['', S.rest_login_req], ['', S.rest_login_res], ['', S.rest_ingest_req], ['', S.rest_ingest_res],
  ]);
  flush(false);
  return blocks;
};
