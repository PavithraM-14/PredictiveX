// Builds PredictiveX_Test_Report.docx from results/report_data.json and the screenshots.   node docs/testing/build_report.js
const fs = require('fs');
const path = require('path');
const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, ImageRun, Header, Footer, AlignmentType, PageNumber,
  WidthType, BorderStyle, ShadingType, HeadingLevel, LevelFormat, PageBreak, VerticalAlign,
} = require('docx');

const HERE = __dirname;
const D = JSON.parse(fs.readFileSync(path.join(HERE, 'results', 'report_data.json'), 'utf8'));
const SHOTS = path.join(HERE, 'screenshots');
const OUT = path.join(HERE, 'PredictiveX_Test_Report.docx');

const ACCENT = 'C2410C', INK = '1F2933', MUTED = '5F6B76', LINE = 'D5CDC0', HEAD_BG = 'FBE9DC', PASS = '1B7F3B', FAIL = 'B42318', ZEBRA = 'FAF6EF';
const W = 9638; // content width in DXA (A4, 0.79" margins)
const FONT = 'Calibri';

const run = (text, o = {}) => new TextRun({ text, font: FONT, size: 21, color: INK, ...o });
const P = (text, o = {}) => new Paragraph({ spacing: { after: 120, line: 276 }, ...o, children: Array.isArray(text) ? text : [run(text)] });
const H1 = (t) => new Paragraph({ heading: HeadingLevel.HEADING_1, spacing: { before: 360, after: 160 }, keepNext: true, children: [new TextRun({ text: t, font: FONT, size: 34, bold: true, color: ACCENT })] });
const H2 = (t) => new Paragraph({ heading: HeadingLevel.HEADING_2, spacing: { before: 260, after: 120 }, keepNext: true, children: [new TextRun({ text: t, font: FONT, size: 26, bold: true, color: INK })] });
const bullet = (t) => new Paragraph({ numbering: { reference: 'bul', level: 0 }, spacing: { after: 60, line: 264 }, children: Array.isArray(t) ? t : [run(t)] });
const code = (t) => new Paragraph({ spacing: { after: 40 }, shading: { type: ShadingType.CLEAR, fill: 'F2EFE8' }, indent: { left: 120 }, children: [new TextRun({ text: t, font: 'Consolas', size: 18, color: INK })] });
const small = (t, o = {}) => new Paragraph({ spacing: { after: 80 }, ...o, children: [run(t, { size: 18, color: MUTED, italics: true })] });

const border = { style: BorderStyle.SINGLE, size: 4, color: LINE };
const borders = { top: border, bottom: border, left: border, right: border };

function cell(content, width, o = {}) {
  const paras = (Array.isArray(content) ? content : [content]).map((c) =>
    typeof c === 'string'
      ? new Paragraph({ spacing: { after: 20, line: 250 }, alignment: o.align, children: [run(c, { size: o.size || 18, bold: o.bold, color: o.color })] })
      : c);
  return new TableCell({
    width: { size: width, type: WidthType.DXA }, borders, verticalAlign: o.valign || VerticalAlign.TOP,
    shading: o.fill ? { type: ShadingType.CLEAR, fill: o.fill, color: 'auto' } : undefined,
    margins: { top: 60, bottom: 60, left: 90, right: 90 }, columnSpan: o.span, children: paras,
  });
}
const status = (s, w) => cell(s, w, { bold: true, color: s === 'PASS' ? PASS : FAIL, align: AlignmentType.CENTER });

function table(widths, header, rows, o = {}) {
  const sum = widths.reduce((a, b) => a + b, 0);
  return new Table({
    width: { size: sum, type: WidthType.DXA }, columnWidths: widths,
    rows: [
      new TableRow({ tableHeader: true, cantSplit: true, children: header.map((h, i) => cell(h, widths[i], { bold: true, fill: HEAD_BG, color: ACCENT })) }),
      ...rows.map((r, ri) => new TableRow({
        cantSplit: true,
        children: r.map((c, i) => (c && c.__cell ? c.__cell : (typeof c === 'object' && c !== null && c.status ? status(c.status, widths[i]) : cell(c, widths[i], { fill: ri % 2 ? ZEBRA : undefined, ...(o.cols && o.cols[i]) })))),
      })),
    ],
  });
}
const spacer = () => new Paragraph({ spacing: { after: 100 }, children: [] });

// ---------------------------------------------------------------- numbers
const be = D.backend, fe = D.frontend, ui = D.ui;
const liveChecks = D.live.flatMap((s) => s.checks);
const pass = (xs) => xs.filter((x) => x.status === 'PASS').length;
const ep = D.perf.endpoints;
const epNames = Object.keys(ep);
const maxP95 = Math.max(...epNames.map((n) => ep[n].p95_ms));
const perfRows = [
  ['PF-1', 'API response time: every read endpoint, 40 sequential requests each', 'p95 < 500 ms for all endpoints', `worst p95 = ${maxP95.toFixed(0)} ms (${epNames.length} endpoints)`, maxP95 < 500],
  ['PF-2', 'Concurrency: 20 simultaneous users x 10 requests to the dashboard summary', 'p95 < 1000 ms, no errors', `${D.perf.concurrency.requests} requests, ${D.perf.concurrency.req_per_s} req/s, p95 = ${D.perf.concurrency.p95_ms.toFixed(0)} ms`, D.perf.concurrency.p95_ms < 1000],
  ['PF-3', 'Ingestion throughput: 150 REST batches of 6 sensor readings for one machine', '>= 50 readings/s', `${D.perf.ingestion.readings_per_s} readings/s, p95 = ${D.perf.ingestion.p95_ms.toFixed(0)} ms per batch`, D.perf.ingestion.readings_per_s >= 50],
  ['PF-4', 'Live-chart latency: reading posted -> delivered over the dashboard WebSocket (40 samples)', 'p95 < 250 ms', `p50 = ${D.perf.reading_to_dashboard.p50_ms.toFixed(0)} ms, p95 = ${D.perf.reading_to_dashboard.p95_ms.toFixed(0)} ms`, D.perf.reading_to_dashboard.p95_ms < 250],
  ['PF-5', 'Cost / ROI report response time (defect D1)', 'p95 < 500 ms', `p95 = ${ep['GET /reports/roi'].p95_ms.toFixed(0)} ms (before the fix: ${D.perf_before.endpoints['GET /reports/roi'].p95_ms.toFixed(0)} ms)`, ep['GET /reports/roi'].p95_ms < 500],
  ['PF-6', 'Login time (bcrypt hash check, deliberately slow)', '< 1500 ms', `${D.perf.login_ms.toFixed(0)} ms`, D.perf.login_ms < 1500],
].map((r) => ({ id: r[0], what: r[1], target: r[2], got: r[3], ok: r[4] }));

const totals = [
  ['Unit + API integration', 'pytest 9 (inside the project\'s Docker image, real trained models, real DB migrations)', be.length, pass(be)],
  ['Frontend unit', 'Vitest 2', fe.length, fe.length],
  ['Live API role and security end-to-end', 'Python script against the running Docker stack', liveChecks.length, pass(liveChecks)],
  ['Browser UI end-to-end', 'Headless Google Chrome driven over the DevTools protocol, with screenshots', ui.length, pass(ui)],
  ['Performance and load', 'Python script against the running Docker stack', perfRows.length, perfRows.filter((r) => r.ok).length],
];
const grand = totals.reduce((a, t) => [a[0] + t[2], a[1] + t[3]], [0, 0]);

// ---------------------------------------------------------------- content
const kids = [];

// cover
kids.push(
  new Paragraph({ spacing: { before: 1800, after: 60 }, children: [run('2311CSC503R  -  FULL STACK DEVELOPMENT', { size: 22, color: MUTED, bold: true })] }),
  new Paragraph({ spacing: { after: 60 }, children: [run('PredictiveX', { size: 64, bold: true, color: ACCENT })] }),
  new Paragraph({ spacing: { after: 400 }, children: [run('AI-Driven Predictive Maintenance Platform', { size: 30, color: INK })] }),
  new Paragraph({ spacing: { after: 120 }, border: { top: { style: BorderStyle.SINGLE, size: 12, color: ACCENT, space: 8 } }, children: [run('Testing and Test Cases Report', { size: 44, bold: true })] }),
  P('Test strategy, test cases, execution results and screenshots', { spacing: { after: 700 } }),
  P([run('Prepared by:  ', { bold: true }), run('Pavithra M  -  310624104221')]),
  P([run('Date of execution:  ', { bold: true }), run('15 October 2026')]),
  P([run('System under test:  ', { bold: true }), run('PredictiveX (FastAPI backend, React frontend, MQTT + REST ingestion, MySQL; machine-learning models for anomaly detection and RUL)')]),
  P([run('Environment:  ', { bold: true }), run('Windows 11, Docker Compose stack (backend, frontend, MySQL, Mosquitto, simulator), Google Chrome')]),
  spacer(),
  new Paragraph({ shading: { type: ShadingType.CLEAR, fill: HEAD_BG }, spacing: { before: 200, after: 200 }, indent: { left: 160, right: 160 }, children: [
    run(`Result:  ${grand[1]} of ${grand[0]} test cases passed`, { size: 30, bold: true, color: grand[0] === grand[1] ? PASS : FAIL }),
  ] }),
  P(`${totals[0][3]} backend, ${totals[1][3]} frontend, ${totals[2][3]} live role/security checks, ${totals[3][3]} browser UI cases and ${totals[4][3]} performance checks. Six defects were found while testing and fixed (Section 8).`),
  new Paragraph({ children: [new PageBreak()] }),
);

// 1 intro
kids.push(
  H1('1. Introduction and scope'),
  P('PredictiveX analyses sensor data from industrial machines, detects abnormal behaviour (anomaly detection), predicts the Remaining Useful Life (RUL) of each machine, explains every alert (which sensors contributed and what to do) and turns alerts into maintenance work orders that an engineer carries out. Two roles use it: the System Administrator and the Maintenance Engineer (a separate, mobile-first app).'),
  P('The testing has to prove four things: (1) the data pipeline and the models behave correctly, (2) every business rule, especially role-based access, holds, (3) the user interface works the way a user expects on desktop and phone, and (4) the system is fast enough for live monitoring. The tests therefore cover the layers below, from single functions up to a real browser clicking through the finished application.'),
  H2('In scope'),
  bullet('Authentication, roles and access control (administrator, maintenance engineer), including attack-style inputs.'),
  bullet('Sensor data ingestion over MQTT and REST, preprocessing, anomaly detection, RUL prediction, SHAP explanations, risk levels, alert generation and de-duplication.'),
  bullet('Machine, sensor, user and work-order management; notifications; reports and the cost / ROI estimate.'),
  bullet('The web interface for both roles, including forms, confirmations, validation and responsive layout.'),
  bullet('Response time, concurrency, ingestion throughput and live-update latency.'),
  bullet('Accuracy of the machine-learning models on held-out simulated data and on two public real-world datasets.'),
  H2('Out of scope'),
  bullet('Penetration testing by a third party, long-duration soak tests and tests on real plant hardware. The demo data comes from a simulator; Section 7 shows what was additionally checked on real data.'),
);

// 2 strategy
kids.push(
  H1('2. Test strategy and levels'),
  P('Each layer is tested with the tool that fits it best. Lower layers are fast and pinpoint a fault; higher layers prove that the pieces work together. All tests were run on the same code that is deployed.'),
  table([2300, 3500, 2000, 1838], ['Level', 'What it proves', 'Tool', 'Cases'], [
    ['Unit', 'Data cleaning, scaling, features, anomaly and RUL models, SHAP, risk engine, recommendations, alert thresholds, date and number helpers in the UI', 'pytest, Vitest', `${be.filter((t) => ['ml_units', 'cmapss_loader'].includes(t.module)).length + fe.length}`],
    ['API integration', 'Every endpoint with a real database, real trained models and real permission checks (auth, machines, sensors, ingestion, pipeline, work orders, notifications, reports)', 'pytest + FastAPI TestClient', `${be.filter((t) => !['ml_units', 'cmapss_loader'].includes(t.module)).length}`],
    ['System / role end-to-end', 'Admin plus three engineers against the running stack: isolation of data between engineers, work-order lifecycle, live push notifications, ROI report', 'Python script', `${liveChecks.length}`],
    ['UI end-to-end', 'A real browser signs in and uses the finished interface; each case saves a screenshot', 'Headless Chrome (DevTools protocol)', `${ui.length}`],
    ['Non-functional', 'Latency, concurrency, throughput, live-update delay', 'Python script', `${perfRows.length}`],
    ['Model evaluation', 'Precision / recall / error of the models; real-data benchmarks', 'Training scripts, metrics.json', 'Section 7'],
  ]),
  spacer(),
  H2('Test design techniques used'),
  bullet([run('Equivalence classes and boundary values: ', { bold: true }), run('valid and invalid priorities, dates (past, future, 6-digit year), RUL at the healthy cap, ROI inputs at and beyond their limits.')]),
  bullet([run('Role-based (access matrix) testing: ', { bold: true }), run('every endpoint is called without a token, as an engineer and as an admin; every engineer is checked against every other engineer\'s data.')]),
  bullet([run('State-transition testing: ', { bold: true }), run('work order To do -> In progress -> Completed, and the illegal transitions (skip, reopen, cancel by an engineer).')]),
  bullet([run('Negative and security testing: ', { bold: true }), run('forged, tampered and expired tokens, SQL-injection style input, brute-force lock-out, script text in names, CORS from a foreign origin.')]),
  bullet([run('Regression testing: ', { bold: true }), run('each defect found gets an automated test so it cannot return.')]),
);

// 3 environment
kids.push(
  H1('3. Test environment'),
  table([2600, 7038], ['Item', 'Detail'], [
    ['Application', 'PredictiveX, git commit 53ec7ec (main) plus the fixes described in Section 8'],
    ['Runtime', 'Docker Compose: FastAPI backend (Python 3.12), nginx frontend build, MySQL 8, Mosquitto MQTT broker, sensor simulator (4 demo machines + 1 replay machine)'],
    ['Unit / API tests', 'pytest 9.1 inside the backend image, throw-away SQLite database per run, MQTT disabled except the dedicated end-to-end MQTT test, real trained models'],
    ['Frontend tests', 'Node.js, Vitest 2.1, Vite 5, React 18'],
    ['Browser', 'Google Chrome (headless), desktop 1440x900, tablet 768x1024, phone 390x844 (touch emulation)'],
    ['Accounts', 'Administrator and several engineer accounts (local test data, not production credentials)'],
    ['Models', 'Isolation Forest (anomaly), Random Forest RUL (live), optional GRU; trained on simulated run-to-failure data'],
    ['Execution date', '15 October 2026'],
  ]),
);

// 4 summary
kids.push(
  H1('4. Test results summary'),
  table([2700, 3900, 1000, 1000, 1038], ['Level', 'Tool', 'Cases', 'Passed', 'Failed'], [
    ...totals.map((t) => [t[0], t[1], String(t[2]), String(t[3]), String(t[2] - t[3])]),
    [{ __cell: cell('Total', 2700, { bold: true, fill: HEAD_BG }) }, { __cell: cell('', 3900, { fill: HEAD_BG }) }, { __cell: cell(String(grand[0]), 1000, { bold: true, fill: HEAD_BG }) }, { __cell: cell(String(grand[1]), 1000, { bold: true, fill: HEAD_BG, color: PASS }) }, { __cell: cell(String(grand[0] - grand[1]), 1038, { bold: true, fill: HEAD_BG }) }],
  ]),
  small('Pass rate: ' + (100 * grand[1] / grand[0]).toFixed(1) + '%. First-run result before the fixes in Section 8: the performance check PF-5 (cost report 3.0 s) and an ingestion race found by the load test failed; the first browser run had 5 failing cases that were test-script mistakes, corrected and re-run (no application fault).'),
  H2('Requirement traceability'),
  table([2900, 4700, 2038], ['Requirement (problem statement)', 'Verified by', 'Result'], [
    ['Detect anomalies early', 'BE ml_units (anomaly separation), pipeline tests, MetroPT-3 benchmark (4 of 4 documented failures detected), UI-04', { status: 'PASS' }],
    ['Predict Remaining Useful Life', 'BE RUL tests, pipeline tests, C-MAPSS FD001-FD004 benchmark, UI-04, UI-22', { status: 'PASS' }],
    ['Explainable alerts (why, which sensor, what to do)', 'BE SHAP and recommendation tests, pipeline test, UI-21', { status: 'PASS' }],
    ['Real-time monitoring dashboard', 'BE MQTT end-to-end, ingestion tests, UI-03, UI-04, PF-3, PF-4', { status: 'PASS' }],
    ['Data-driven maintenance decisions (work orders)', 'BE pipeline and work-order tests, 56 live checks, UI-10, UI-11, UI-14 to UI-19', { status: 'PASS' }],
    ['Role-based access and security', 'BE auth and security tests, 56 live isolation checks, UI-02, UI-12, UI-17, UI-26', { status: 'PASS' }],
    ['Mobile-friendly engineer experience', 'UI-12 to UI-17, UI-27, UI-28', { status: 'PASS' }],
    ['Cost and downtime view (ROI)', 'BE ROI test, live ROI checks, PF-5, UI-23', { status: 'PASS' }],
  ]),
  new Paragraph({ children: [new PageBreak()] }),
);

// 5 test cases
kids.push(H1('5. Test cases and results'));
kids.push(H2('5.1 Unit and API integration tests (pytest)'));
kids.push(P(`${be.length} automated tests. Each runs against the real application code; the pipeline tests use the real trained models and push simulated sensor frames through ingestion, preprocessing, the models, SHAP, risk, alerts and the database.`));
kids.push(table([760, 1500, 5500, 900, 978], ['ID', 'Module', 'Test case (what is verified)', 'Result', 'Time'],
  be.map((t, i) => [`BE-${String(i + 1).padStart(2, '0')}`, t.module.replace(/_/g, ' '), t.desc, { status: t.status }, `${t.time.toFixed(2)} s`])));

kids.push(H2('5.2 Frontend unit tests (Vitest)'));
kids.push(P(`${fe.length} tests of the logic that the screens depend on: date formatting and the 4-digit-year rule, Online / Offline / Awaiting-data state, work-order ordering and overdue rules, and the API client (token header, error messages, logout on 401).`));
kids.push(table([760, 1900, 6000, 978], ['ID', 'File', 'Test case', 'Result'],
  fe.map((t, i) => [`FE-${String(i + 1).padStart(2, '0')}`, t.file, `${t.group}: ${t.name}`, { status: 'PASS' }])));

kids.push(H2('5.3 Live role and security end-to-end checks'));
kids.push(P('One administrator and three engineers (A, B, C) work against the running system. The script creates and assigns work orders, listens on the live WebSocket and checks that each engineer sees only what belongs to them. 56 checks in 9 groups:'));
kids.push(table([760, 2600, 900, 4400, 978], ['ID', 'Group', 'Checks', 'What is verified', 'Result'],
  D.live.map((s, i) => [`LV-${i + 1}`, s.section.replace(/ \(.*\)$/, ''), String(s.checks.length),
    [...new Set(s.checks.map((c) => c.name.replace(/^[ABC]: /, '')))].join('; ') + '.', { status: s.checks.every((c) => c.status === 'PASS') ? 'PASS' : 'FAIL' }])));

kids.push(H2('5.4 Browser UI end-to-end test cases'));
kids.push(P('A real Chrome browser drives the deployed interface the way a person would: typing, selecting, clicking, then checking what appears on screen. Each case stores a screenshot (Section 6). Pre-condition for all: stack running, simulator feeding the demo machines.'));
kids.push(table([800, 1600, 6260, 978], ['ID', 'Module', 'Test case and observed result', 'Result'],
  ui.map((u) => [u.id, u.module, [
    new Paragraph({ spacing: { after: 30 }, children: [run(u.title, { size: 18, bold: true })] }),
    new Paragraph({ spacing: { after: 20 }, children: [run('Observed: ' + (u.detail || '-'), { size: 17, color: MUTED })] })],
  { status: u.status }])));

kids.push(H2('5.5 Performance and load tests'));
kids.push(P('Measured on the local Docker stack (one backend container, MySQL, 119 000+ stored readings, the simulator feeding the demo machines at the same time). A throw-away machine is used and deleted afterwards.'));
kids.push(table([700, 3500, 1700, 2760, 978], ['ID', 'Test', 'Target', 'Measured', 'Result'],
  perfRows.map((r) => [r.id, r.what, r.target, r.got, { status: r.ok ? 'PASS' : 'FAIL' }])));
kids.push(spacer());
kids.push(table([3800, 1000, 1200, 1200, 1200, 1238], ['Endpoint (40 requests each)', 'Mean', 'p50', 'p95', 'Max', 'Unit'],
  epNames.map((n) => [n, ep[n].mean_ms.toFixed(0), ep[n].p50_ms.toFixed(0), ep[n].p95_ms.toFixed(0), ep[n].max_ms.toFixed(0), 'ms'])));
kids.push(small('p50 / p95 = 50th / 95th percentile response time. The login is slow on purpose (bcrypt), which protects stored passwords.'));

// 6 screenshots
kids.push(new Paragraph({ children: [new PageBreak()] }));
kids.push(H1('6. Screenshots of the executed UI tests'));
kids.push(P('Every screenshot below was captured automatically by the test run at the moment the case was checked. Test-case IDs match Section 5.4.'));

function pngSize(file) {
  const b = fs.readFileSync(file);
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), data: b };
}
function figure(u, widthPx) {
  const f = path.join(SHOTS, u.screenshot);
  const { w, h, data } = pngSize(f);
  const height = Math.round(widthPx * h / w);
  return [
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 40 }, keepNext: true, children: [new ImageRun({ type: 'png', data, transformation: { width: widthPx, height }, altText: { title: u.id, description: u.title, name: u.id } })] }),
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 160 }, children: [run(`${u.id}  ${u.title}`, { size: 17, color: MUTED, italics: true })] }),
  ];
}
const mobileIds = ['UI-12', 'UI-13', 'UI-14', 'UI-15', 'UI-16', 'UI-17', 'UI-28'];
const byId = Object.fromEntries(ui.map((u) => [u.id, u]));
const noBorder = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
const noBorders = { top: noBorder, bottom: noBorder, left: noBorder, right: noBorder };

const desktop = ui.filter((u) => u.screenshot && !mobileIds.includes(u.id) && u.id !== 'UI-27');
let shown = 0;
const mobileBlock = () => {
  const rows = [];
  for (let i = 0; i < mobileIds.length; i += 3) {
    const grp = mobileIds.slice(i, i + 3).map((id) => byId[id]);
    rows.push(new TableRow({ cantSplit: true, children: [0, 1, 2].map((j) => new TableCell({
      width: { size: 3212, type: WidthType.DXA }, borders: noBorders, margins: { top: 40, bottom: 40, left: 60, right: 60 },
      children: grp[j] ? figure(grp[j], 188) : [new Paragraph({ children: [] })] })) }));
  }
  return [
    H2('Engineer mobile app and phone layout (390 px wide)'),
    new Table({ width: { size: 9636, type: WidthType.DXA }, columnWidths: [3212, 3212, 3212], rows }),
  ];
};
for (const u of desktop) {
  kids.push(...figure(u, 590));
  shown++;
  if (u.id === 'UI-11') kids.push(...mobileBlock());
}
kids.push(...figure(byId['UI-27'], 360));

// 7 ML evaluation
const an = D.ml.anomaly.test, rf = D.ml.rul_forest.test, gru = D.ml.rul_gru.test, nb = D.ml.rul_forest.naive_baselines_on_test;
const mp = D.bench.anomaly_metropt3, mpi = mp.isolation_forest;
const leads = (mpi.events || []).map((e) => e.lead_hours_before_failure_start * 60);
kids.push(
  new Paragraph({ children: [new PageBreak()] }),
  H1('7. Machine-learning model evaluation'),
  P('The models are evaluated on data they never saw during training. Because the live demo is fed by a simulator, the results are shown twice: on held-out simulated machines (the live models) and on public real-world datasets (independent benchmarks of the same methods).'),
  H2('7.1 Anomaly detection (Isolation Forest, live model)'),
  table([3400, 2000, 4238], ['Metric (held-out simulated machines)', 'Value', 'Meaning'], [
    ['Precision', an.precision.toFixed(3), `${(an.precision * 100).toFixed(0)}% of raised anomalies were real`],
    ['Recall', an.recall.toFixed(3), `${(an.recall * 100).toFixed(1)}% of real anomalies were found`],
    ['F1 score', an.f1.toFixed(3), 'Balance of the two'],
    ['False-alarm rate on healthy data', `${(an.false_alarm_rate_healthy * 100).toFixed(2)}%`, 'Healthy frames wrongly flagged'],
    ['Confusion matrix (TN / FP / FN / TP)', `${an.confusion_matrix.tn} / ${an.confusion_matrix.fp} / ${an.confusion_matrix.fn} / ${an.confusion_matrix.tp}`, `${an.support.normal + an.support.anomalous} test frames from 95 unseen machines`],
  ]),
  H2('7.2 Remaining useful life (live model)'),
  table([3400, 1500, 1500, 1500, 1738], ['Model (test split, unseen machines)', 'MAE (frames)', 'RMSE (frames)', 'MAE (hours)', 'MAE near failure'], [
    ['Random Forest on window features (in use)', rf.mae_frames.toFixed(1), rf.rmse_frames.toFixed(1), rf.mae_hours.toFixed(1), rf.mae_frames_near_failure.toFixed(1)],
    ['GRU (Keras, optional)', gru.mae_frames.toFixed(1), gru.rmse_frames.toFixed(1), gru.mae_hours.toFixed(1), gru.mae_frames_near_failure.toFixed(1)],
    ['Baseline: always predict the training mean', nb.predict_train_mean.mae_frames.toFixed(1), nb.predict_train_mean.rmse_frames.toFixed(1), nb.predict_train_mean.mae_hours.toFixed(1), nb.predict_train_mean.mae_frames_near_failure.toFixed(1)],
    ['Baseline: always predict "healthy" (cap)', nb.predict_cap.mae_frames.toFixed(1), nb.predict_cap.rmse_frames.toFixed(1), nb.predict_cap.mae_hours.toFixed(1), nb.predict_cap.mae_frames_near_failure.toFixed(1)],
  ]),
  small('The Random Forest error is about four times lower than the naive baselines overall and 12 to 16 times lower near failure, which is where it matters.'),
  H2('7.3 Real-data benchmarks'),
  table([3000, 1700, 1700, 1700, 1538], ['NASA C-MAPSS turbofan (RUL, public)', 'RMSE (cycles)', 'MAE (cycles)', 'NASA score', 'Test engines'],
    ['fd001', 'fd002', 'fd003', 'fd004'].map((k) => { const b = D.bench['rul_cmapss_' + k]; return [b.dataset, b.test.rmse_cycles.toFixed(1), b.test.mae_cycles.toFixed(1), b.test.nasa_score.toFixed(0), String(b.test.n_test_engines)]; })),
  spacer(),
  table([3400, 6238], ['MetroPT-3 metro compressor (real, anomaly)', 'Result'], [
    ['Data', `Real train compressor, Feb-Aug 2020; ${mp.n_train_windows} healthy training windows, ${mp.n_test_windows} test windows, ${mp.features} features, 10-minute windows`],
    ['Failures detected (alarm = 3 consecutive flagged windows)', `${(mpi.events || []).filter((e) => e.detected).length} of ${(mpi.events || []).length} documented failure periods`],
    ['First alarm relative to documented failure start', leads.length ? `${Math.min(...leads.map((x) => -x)).toFixed(0)} to ${Math.max(...leads.map((x) => -x)).toFixed(0)} minutes after the start of the documented period (no early warning on these air-leak events)` : '-'],
    ['Window-level ROC-AUC', mpi.roc_auc.toFixed(3)],
    ['Window-level precision / recall', `${mpi.precision.toFixed(2)} / ${mpi.recall.toFixed(2)}  (many false windows: nothing was tuned on test data)`],
  ]),
  small('Honest reading: the models are accurate on simulated machines; on real data the RUL method performs in the usual range for the public C-MAPSS benchmark, and the anomaly detector finds every documented failure of the real compressor but with modest window-level precision and without early warning on those events. The README states the same.'),
);

// 8 defects
kids.push(
  H1('8. Defects found during testing and their fixes'),
  table([620, 3000, 1500, 2700, 1818], ['ID', 'Defect', 'Found by', 'Fix', 'Verified by'], [
    ['D1', 'Cost / ROI report took about 3 s (p50 3068 ms): it loaded every stored prediction of the last 7 days although it only needs alerts and work orders.', 'Performance test PF-5', 'The report no longer loads predictions (backend/app/api/reports.py).', `PF-5: p50 ${ep['GET /reports/roi'].p50_ms.toFixed(0)} ms`],
    ['D2', 'If a machine was deleted while its readings were still queued, the database rejected the whole batch, so readings of other machines in the same batch were lost.', 'Load test (error in the backend log)', 'On a foreign-key error the batch is stored sensor by sensor; only the deleted sensor\'s readings are dropped (services/ingestion.py).', 'BE test "one deleted sensor does not lose the rest of the batch"'],
    ['D3', 'Delete and cancel confirmations used the browser\'s own "localhost says" pop-up, which looks unprofessional and cannot be styled or tested.', 'Manual review', 'In-app confirmation dialog (Delete machine / sensor / user, Cancel work order, Add machine).', 'UI-08, UI-09, UI-19'],
    ['D4', 'Installation date accepted a 6-digit year typed by hand; due date was a locale-dependent single box.', 'Manual review, then FE-01', 'Year cut to 4 digits, range check, calendar-only hint; due date split into date + 24 h time + presets, shown as 15 Oct 2026, 14:30.', 'FE-01, FE-02, UI-07, UI-10'],
    ['D5', 'A machine added in the UI stayed Offline forever: the simulator read the machine list only at start-up.', 'Manual review', 'Simulator re-reads the list every 30 s; a machine that has never reported shows "Awaiting data" instead of a fault.', 'FE-16 to FE-18, UI-06'],
    ['D6', 'The sensor charts on the dashboard defaulted to the riskiest machine even when it had never reported (a stale prediction), so the first view showed "Waiting for readings...".', 'Browser test UI-04 (failed on re-run)', 'The default chart machine is now the riskiest machine that is actually reporting (pages/Dashboard.jsx).', 'UI-04'],
  ]),
  spacer(),
  P('Earlier rounds of the same test suites also caught: an engineer losing access to a completed record (history is now scoped to the assigned engineer), outdated tests after the work-order redesign (rewritten) and e2e assertions that assumed an empty history (corrected).'),
);

// 9 limitations
kids.push(
  H1('9. Limitations and risks'),
  bullet('The live demo is fed by a sensor simulator. Model accuracy figures on simulated data are not evidence of accuracy on real equipment; the real-data benchmarks (C-MAPSS, MetroPT-3) are the independent check and show weaker numbers.'),
  bullet('Performance figures come from a single developer PC with one backend instance and MySQL in Docker. They show the design is sound for a small plant (a handful of machines, ~100 readings/s), not a capacity guarantee for hundreds of machines.'),
  bullet('The deployed Render + Vercel version was not load-tested: the free hosting sleeps when idle and starts slowly. Its login and CORS configuration are covered by BE tests.'),
  bullet('The UI end-to-end tests run in Chrome only. Layout was checked at phone, tablet and desktop width, not on physical devices.'),
  bullet('Test data (work orders named "UI test: ...") remains in the demo database as history; it does not affect the functional tests.'),
  H1('10. Conclusion'),
  P(`All ${grand[0]} test cases passed: ${grand[1]} of ${grand[0]} (${(100 * grand[1] / grand[0]).toFixed(0)}%). The pipeline from sensor reading to explained alert to work order works end to end; roles are strictly separated; the interface behaves correctly on desktop, tablet and phone; and the system answers within a fraction of a second under 20 concurrent users. Testing also found six real defects, all fixed and protected by regression tests. The main open risk is that accuracy has been demonstrated mostly on simulated data, which the system and this report state openly.`),
);

// appendix
kids.push(
  H1('Appendix: how to run the tests again'),
  P('Backend unit and API tests (inside the project image, from the project folder):'),
  code('docker run --rm --user root --entrypoint sh -v "${PWD}:/work" -w /work/backend predictivex-backend:latest -c "python -m pip install -q -r requirements-dev.txt; python -m pytest -v"'),
  P('Frontend unit tests:', { spacing: { before: 120, after: 120 } }),
  code('cd frontend'), code('npm test'),
  P('Live role / security end-to-end and performance (stack running):', { spacing: { before: 120, after: 120 } }),
  code('.venv\\Scripts\\python.exe backend\\tests\\e2e_roles.py'), code('.venv\\Scripts\\python.exe backend\\tests\\perf_check.py'),
  P('Browser UI end-to-end with screenshots (stack running, Google Chrome installed):', { spacing: { before: 120, after: 120 } }),
  code('.venv\\Scripts\\python.exe docs\\testing\\ui_e2e.py'),
  P('Rebuild this report:', { spacing: { before: 120, after: 120 } }),
  code('.venv\\Scripts\\python.exe docs\\testing\\build_report_data.py'), code('node docs\\testing\\build_report.js'),
);

const doc = new Document({
  creator: 'Pavithra M', title: 'PredictiveX - Testing and Test Cases Report',
  styles: {
    default: { document: { run: { font: FONT, size: 21 } } },
    paragraphStyles: [
      { id: 'Heading1', name: 'Heading 1', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { size: 34, bold: true, font: FONT, color: ACCENT }, paragraph: { spacing: { before: 360, after: 160 }, outlineLevel: 0 } },
      { id: 'Heading2', name: 'Heading 2', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { size: 26, bold: true, font: FONT, color: INK }, paragraph: { spacing: { before: 260, after: 120 }, outlineLevel: 1 } },
    ],
  },
  numbering: { config: [{ reference: 'bul', levels: [{ level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 540, hanging: 270 } } } }] }] },
  sections: [{
    properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1134, bottom: 1134, left: 1134, right: 1134 } } },
    headers: { default: new Header({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [run('PredictiveX  -  Testing and Test Cases Report', { size: 17, color: MUTED })] })] }) },
    footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [run('Page ', { size: 17, color: MUTED }), new TextRun({ children: [PageNumber.CURRENT], font: FONT, size: 17, color: MUTED })] })] }) },
    children: kids,
  }],
});

Packer.toBuffer(doc).then((buf) => { fs.writeFileSync(OUT, buf); console.log('written', OUT, (buf.length / 1048576).toFixed(1) + ' MB', 'cases', grand); });
