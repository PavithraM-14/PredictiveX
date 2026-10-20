// Builds PredictiveX_Project_Report.docx (version 3): Easwari Engineering College format, department's finalised contents,
// layout modelled on the department's sample report (double page border, borderless contents tables, captions without colon).
//   node docs/report/build_v3.js     (run again after compute_v3.py so the contents tables show the page numbers)
const fs = require('fs');
const path = require('path');
const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, ImageRun, Footer, AlignmentType, PageNumber, NumberFormat, WidthType, BorderStyle,
  LevelFormat, PageOrientation, VerticalAlign, PageBorderDisplay, PageBorderOffsetFrom, PageBorderZOrder, TabStopType,
} = require('docx');
const L = require('./lib2');
const buildBody = require('./content_v3');
const { r, REG, W } = L;

const HERE = __dirname;
const S = JSON.parse(fs.readFileSync(path.join(HERE, 'snippets.json'), 'utf8'));
const T = JSON.parse(fs.readFileSync(path.join(HERE, '..', 'testing', 'results', 'report_data.json'), 'utf8'));
const PAGES = fs.existsSync(path.join(HERE, 'pages.json')) ? JSON.parse(fs.readFileSync(path.join(HERE, 'pages.json'), 'utf8')) : {};
const LOGO = path.join(HERE, 'assets', 'logo.jpeg');

const TITLE = 'PREDICTIVEX: AI-DRIVEN PREDICTIVE MAINTENANCE SYSTEM';
const NAME = 'PAVITHRA M';
const REG_NO = '310624104221';
const DEPT = 'COMPUTER SCIENCE AND ENGINEERING';
const DEPT_TC = 'Computer Science and Engineering';
const WHEN = 'OCTOBER 2026';
const VIVA_DATE = '21.10.2026';
const GUIDE = 'Nagamani Segalla';
const HOD = 'Dr.S.Cloudin';

const logo = (w) => {
  const s = L.jpgSize(LOGO);
  return new ImageRun({ type: 'jpg', data: s.data, transformation: { width: w, height: Math.round(w * s.h / s.w) }, altText: { title: 'logo', description: 'college logo', name: 'logo' } });
};
const c = (text, o = {}) => new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: o.before || 0, after: o.after ?? 120, line: 300 }, children: [r(text, { size: o.size || 24, bold: o.bold, italics: o.italics })] });
const noB = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
const noBorders = { top: noB, bottom: noB, left: noB, right: noB };
const noTable = { top: noB, bottom: noB, left: noB, right: noB, insideHorizontal: noB, insideVertical: noB };
const line = (t, o = {}) => new Paragraph({ spacing: { after: o.after ?? 40, line: 276 }, children: [r(t, { bold: o.bold })] });

// certificate header: logo on the left, college name centred (as in the sample report)
const collegeHeader = () => [new Table({
  width: { size: W, type: WidthType.DXA }, columnWidths: [1400, W - 1400], borders: noTable,
  rows: [new TableRow({ children: [
    new TableCell({ width: { size: 1400, type: WidthType.DXA }, borders: noBorders, children: [new Paragraph({ children: [logo(78)] })] }),
    new TableCell({ width: { size: W - 1400, type: WidthType.DXA }, borders: noBorders, verticalAlign: VerticalAlign.CENTER, children: [c('EASWARI ENGINEERING COLLEGE', { bold: true, size: 30, after: 0 })] }),
  ] })],
})];

// ------------------------------------------------------------------ cover
const cover = [
  c(TITLE, { bold: true, size: 32, after: 480, before: 360 }),
  c('A PROJECT REPORT', { bold: true, size: 28, after: 360 }),
  c('Submitted by', { italics: true, after: 120 }),
  c(`${NAME} (${REG_NO})`, { bold: true, size: 28, after: 360 }),
  c('in partial fulfillment for the award of the Degree', { italics: true, bold: true, after: 120 }),
  c('of', { italics: true, bold: true, after: 120 }),
  c('BACHELOR OF ENGINEERING', { bold: true, size: 28, after: 120 }),
  c('in', { italics: true, bold: true, after: 120 }),
  c(DEPT, { bold: true, size: 28, after: 360 }),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 240 }, children: [logo(120)] }),
  c('EASWARI ENGINEERING COLLEGE,', { bold: true, size: 28, after: 20 }),
  c('(AN AUTONOMOUS INSTITUTION)', { bold: true, size: 24, after: 20 }),
  c('AFFILIATED TO ANNA UNIVERSITY,', { bold: true, size: 24, after: 20 }),
  c('CHENNAI', { bold: true, size: 24, after: 360 }),
  c(WHEN, { bold: true, size: 28 }),
];

// ------------------------------------------------------------------ certificates
const certBody = (t) => new Paragraph({ alignment: AlignmentType.JUSTIFIED, spacing: { line: 480, after: 120 }, indent: { firstLine: 720 }, children: t });
const half = W / 2;
const bonafide = [
  ...collegeHeader(),
  c('BONAFIDE CERTIFICATE', { bold: true, size: 26, after: 360, before: 240 }),
  certBody([r('Certified that this mini project report titled '), r(`“${TITLE}”`, { bold: true }), r(' is the Bonafide work of '), r(`“${NAME} (${REG_NO})”`, { bold: true }),
    r(', who carried out the project work under my supervision.')]),
  ...L.blank(9),
  new Table({
    width: { size: W, type: WidthType.DXA }, columnWidths: [half, half], borders: noTable,
    rows: [new TableRow({ children: [
      new TableCell({ width: { size: half, type: WidthType.DXA }, borders: noBorders, children: [line('HEAD OF THE DEPARTMENT', { bold: true, after: 60 }), line(HOD, { bold: true }), line('Easwari Engineering College'), line('Ramapuram, Chennai - 600089')] }),
      new TableCell({ width: { size: half, type: WidthType.DXA }, borders: noBorders, children: [line('SUPERVISOR', { bold: true, after: 60 }), line(GUIDE, { bold: true }), line('Easwari Engineering College'), line('Ramapuram, Chennai - 600089')] }),
    ] })],
  }),
];
const viva = [
  ...collegeHeader(),
  c('Certificate of Viva-voce-Examination', { bold: true, size: 26, after: 360, before: 240 }),
  certBody([r('This is to certify that the Viva Voce Examination of the Project Work entitled '), r(`“${TITLE}”`, { bold: true }), r(' submitted by '),
    r(`${NAME} (${REG_NO})`, { bold: true }), r(` in partial fulfillment of the requirements for the award of the degree of Bachelor of Engineering in ${DEPT_TC} was conducted on `),
    r(VIVA_DATE, { bold: true }), r(` in the Department of ${DEPT_TC}, Easwari Engineering College, Ramapuram – Chennai.`)]),
  ...L.blank(6),
  new Table({
    width: { size: W, type: WidthType.DXA }, columnWidths: [half, half], borders: noTable,
    rows: [new TableRow({ children: [
      new TableCell({ width: { size: half, type: WidthType.DXA }, borders: noBorders, children: [new Paragraph({ children: [] })] }),
      new TableCell({ width: { size: half, type: WidthType.DXA }, borders: noBorders, children: [
        new Paragraph({ spacing: { after: 60 }, children: [r('Internal Examiner', { bold: true })] }),
        line(GUIDE), line('Easwari Engineering College'), line('Ramapuram'),
        new Paragraph({ spacing: { before: 360 }, children: [r('Date:')] }),
      ] }),
    ] })],
  }),
];

// ------------------------------------------------------------------ acknowledgement and abstract
const ack = [
  c('ACKNOWLEDGEMENT', { bold: true, size: 28, after: 360, before: 120 }),
  L.body([r('I express my sincere gratitude to the Principal '), r('Dr. P. Deiva Sundari', { bold: true }), r(' and the Management of our college for providing me with the opportunity to carry out this project work.')]),
  L.body([r('I convey my heartfelt thanks to the '), r('Head of the Department', { bold: true }), r(`, Department of ${DEPT_TC}, for the continuous encouragement and support.`)]),
  L.body([r('I am extremely thankful to my project guide '), r(GUIDE, { bold: true }), r(`, Department of ${DEPT_TC}, for valuable guidance, suggestions and motivation throughout the completion of this project.`)]),
  L.body(`I would also like to extend my gratitude to all the faculty members of the Department of ${DEPT_TC} for their support.`),
  L.body('Finally, I thank my parents and friends for their constant encouragement and help during the course of this project.'),
];
const nCases = T.backend.length + T.frontend.length + T.live.reduce((a, s) => a + s.checks.length, 0) + T.ui.length + 6;
const abstract = [
  c('ABSTRACT', { bold: true, size: 28, after: 300, before: 60 }),
  L.body('PredictiveX is an AI-driven predictive maintenance system for industrial machines. It is a full stack web application built with a FastAPI and SQLAlchemy back end, a React front end, a MySQL or PostgreSQL database and scikit-learn models, and it brings the daily work of a maintenance department into one place: a live machine dashboard, sensor and machine management, explained alerts, predictions, work orders, notifications, reports and user management.'),
  L.body('The project addresses four problems of plants that still maintain machines by fixed limits and calendars: failures that are found too late, maintenance that is done without need, no estimate of the remaining life, and alerts that do not say why. To solve them, temperature, vibration, pressure, current, speed and load readings arrive over MQTT or an authenticated REST interface and are cleaned and scaled to each sensor’s normal range. At every sampling frame an Isolation Forest detects abnormal behaviour and a Random Forest, or an optional GRU, predicts the Remaining Useful Life. A SHAP explainer ranks the sensors behind each alert, a risk engine combines anomaly, RUL and sensor deviation into LOW, MEDIUM, HIGH or CRITICAL risk, and rule-based recommendations suggest what to do. An alert can be turned into a work order that the administrator assigns to a maintenance engineer, who uses a separate mobile-first application to start and complete it. Access is controlled by JWT login and roles, and an engineer sees only the machines for which they hold an open work order.'),
  L.body(`The system was tested at five levels by calling the project’s own routers, models and user interface. All ${nCases} test cases passed, covering security and access, ingestion, the models and the pipeline, work orders and notifications, the browser interface and performance. On held-out simulated machines the anomaly detector reaches a recall of 99% with about 1.5% false alarms on healthy data, and the RUL error is about four times lower than naive baselines; benchmarks on NASA C-MAPSS and on real MetroPT-3 compressor data are reported openly. The live demonstration uses a sensor simulator, so accuracy on real equipment still has to be confirmed in a pilot.`),
  L.body([r('Keywords: ', { bold: true }), r('predictive maintenance, anomaly detection, Remaining Useful Life, Explainable AI, SHAP, FastAPI, React, MQTT, work orders.')]),
];

// ------------------------------------------------------------------ body (also fills the REG registry used by the contents tables)
const blocks = buildBody(S, T);

const pg = (map, key) => (map && map[key] !== undefined ? String(map[key]) : '0');
const listTitle = (t) => c(t, { bold: true, size: 28, after: 240, before: 60 });
const rule = { style: BorderStyle.SINGLE, size: 8, color: '000000' };
const tableWidth = (ws) => ws.reduce((a, b) => a + b, 0);

// borderless list table: a heavy rule above and below the header row, no other lines (as in the sample report)
function listTable(widths, header, rows, boldRows = new Set(), indentRows = new Set(), aligns = []) {
  const mk = (txt, w, i, o = {}) => new TableCell({
    width: { size: w, type: WidthType.DXA }, verticalAlign: VerticalAlign.CENTER, margins: { top: 20, bottom: 20, left: 80, right: 80 },
    borders: { top: o.head ? rule : noB, bottom: o.head ? rule : noB, left: noB, right: noB },
    children: [new Paragraph({ alignment: aligns[i] || AlignmentType.LEFT, spacing: { before: 0, after: 0, line: 252 }, indent: { left: o.indent ? 360 : 0 }, children: [r(txt, { bold: o.bold })] })],
  });
  const h = { value: 340, rule: 'atLeast' };
  return new Table({
    width: { size: tableWidth(widths), type: WidthType.DXA }, columnWidths: widths, alignment: AlignmentType.CENTER, borders: noTable,
    rows: [
      new TableRow({ tableHeader: true, cantSplit: true, height: h, children: header.map((x, i) => mk(x, widths[i], i, { head: true, bold: true })) }),
      ...rows.map((row, ri) => new TableRow({ cantSplit: true, height: h, children: row.map((x, i) => mk(x, widths[i], i, { bold: boldRows.has(ri), indent: i === 1 && indentRows.has(ri) })) })),
    ],
  });
}
const RIGHT = AlignmentType.RIGHT;

// Table of contents exactly as finalised by the department (S. No. / Contents / Page No.)
const TOC = [
  ['1', 'Abstract', pg(PAGES.front, 'ABSTRACT'), true],
  ['2', 'List of Figures', pg(PAGES.front, 'LIST OF FIGURES'), true],
  ['3', 'List of Tables', pg(PAGES.front, 'LIST OF TABLES'), true],
  ['4', 'List of Abbreviations', pg(PAGES.front, 'LIST OF ABBREVIATIONS'), true],
  ['5', 'Chapter 1 – Introduction', pg(PAGES.chapters, 'CHAPTER 1'), true],
  ['5.1', 'Project Overview', pg(PAGES.sections, '5.1 Project Overview')],
  ['5.2', 'Problem Statement', pg(PAGES.sections, '5.2 Problem Statement')],
  ['5.3', 'Objectives of the Project', pg(PAGES.sections, '5.3 Objectives of the Project')],
  ['5.4', 'Scope of the Project', pg(PAGES.sections, '5.4 Scope of the Project')],
  ['6', 'Chapter 2 – Existing System and Proposed System', pg(PAGES.chapters, 'CHAPTER 2'), true],
  ['6.1', 'Existing System', pg(PAGES.sections, '6.1 Existing System')],
  ['6.2', 'Limitations of the Existing System', pg(PAGES.sections, '6.2 Limitations of the Existing System')],
  ['6.3', 'Proposed Solution', pg(PAGES.sections, '6.3 Proposed Solution')],
  ['6.4', 'Advantages of the Proposed System', pg(PAGES.sections, '6.4 Advantages of the Proposed System')],
  ['7', 'Chapter 3 – System Analysis and Design', pg(PAGES.chapters, 'CHAPTER 3'), true],
  ['7.1', 'Hardware and Software Requirements', pg(PAGES.sections, '7.1 Hardware and Software Requirements')],
  ['7.2', 'System Architecture', pg(PAGES.sections, '7.2 System Architecture')],
  ['7.3', 'Module Description', pg(PAGES.sections, '7.3 Module Description')],
  ['7.4', 'UML Diagrams / Data Flow Diagram', pg(PAGES.sections, '7.4 UML Diagrams / Data Flow Diagram')],
  ['7.5', 'Algorithm / Flowchart', pg(PAGES.sections, '7.5 Algorithm / Flowchart')],
  ['8', 'Chapter 4 – Implementation', pg(PAGES.chapters, 'CHAPTER 4'), true],
  ['8.1', 'Implementation Details', pg(PAGES.sections, '8.1 Implementation Details')],
  ['8.2', 'Module Implementation', pg(PAGES.sections, '8.2 Module Implementation')],
  ['8.3', 'Tools and Technologies Used', pg(PAGES.sections, '8.3 Tools and Technologies Used')],
  ['9', 'Chapter 5 – Results and Testing', pg(PAGES.chapters, 'CHAPTER 5'), true],
  ['9.1', 'Screenshots and Outputs', pg(PAGES.sections, '9.1 Screenshots and Outputs')],
  ['9.2', 'Testing and Validation', pg(PAGES.sections, '9.2 Testing and Validation')],
  ['9.3', 'Results and Discussion', pg(PAGES.sections, '9.3 Results and Discussion')],
  ['10', 'Chapter 6 – Conclusion and Future Enhancement', pg(PAGES.chapters, 'CHAPTER 6'), true],
  ['10.1', 'Conclusion', pg(PAGES.sections, '10.1 Conclusion')],
  ['10.2', 'Future Enhancements', pg(PAGES.sections, '10.2 Future Enhancements')],
  ['11', 'References / Bibliography', pg(PAGES.chapters, 'REFERENCES / BIBLIOGRAPHY'), true],
  ['12', 'Appendices (Source Code)', pg(PAGES.chapters, 'APPENDICES (SOURCE CODE)'), true],
];
const boldRows = new Set(TOC.map((t, i) => (t[3] ? i : -1)).filter((i) => i >= 0));
const indentRows = new Set(TOC.map((t, i) => (t[3] ? -1 : i)).filter((i) => i >= 0));
const tocPage = [listTitle('TABLE OF CONTENTS'), listTable([1100, 6226, 1700], ['S. No.', 'Contents', 'Page No.'], TOC.map((t) => [t[0], t[1], t[2]]), boldRows, indentRows, [null, null, RIGHT])];
const lof = [listTitle('LIST OF FIGURES'), listTable([1700, 5626, 1700], ['FIGURE NO.', 'TITLE', 'PAGE NO.'], REG.figures.map((x) => [x.id, x.title, pg(PAGES.figures, x.key)]), new Set(), new Set(), [null, null, RIGHT])];
const lot = [listTitle('LIST OF TABLES'), listTable([1700, 5626, 1700], ['TABLE NO.', 'TITLE', 'PAGE NO.'], REG.tables.map((x) => [x.id, x.title, pg(PAGES.tables, x.key)]), new Set(), new Set(), [null, null, RIGHT])];
const ABBR = [
  ['AI', 'Artificial Intelligence'], ['API', 'Application Programming Interface'], ['CORS', 'Cross-Origin Resource Sharing'], ['CRUD', 'Create, Read, Update, Delete'],
  ['CSV', 'Comma-Separated Values'], ['DFD', 'Data Flow Diagram'], ['ER', 'Entity-Relationship'], ['ERP', 'Enterprise Resource Planning'],
  ['GRU', 'Gated Recurrent Unit'], ['HTTP(S)', 'Hypertext Transfer Protocol (Secure)'], ['IoT', 'Internet of Things'], ['JSON', 'JavaScript Object Notation'],
  ['JWT', 'JSON Web Token'], ['MAE', 'Mean Absolute Error'], ['ML', 'Machine Learning'], ['MQTT', 'Message Queuing Telemetry Transport'],
  ['OPC UA', 'Open Platform Communications Unified Architecture'], ['ORM', 'Object-Relational Mapping'], ['PLC', 'Programmable Logic Controller'], ['RBAC', 'Role-Based Access Control'],
  ['REST', 'Representational State Transfer'], ['RMSE', 'Root Mean Square Error'], ['ROC-AUC', 'Area Under the Receiver Operating Characteristic Curve'], ['ROI', 'Return on Investment'],
  ['RUL', 'Remaining Useful Life'], ['SHAP', 'SHapley Additive exPlanations'], ['SQL', 'Structured Query Language'], ['TLS', 'Transport Layer Security'],
  ['UI', 'User Interface'], ['UML', 'Unified Modeling Language'],
];
const abbr = [listTitle('LIST OF ABBREVIATIONS'), listTable([2200, 6826], ['ABBREVIATION', 'EXPANSION'], ABBR)];
fs.writeFileSync(path.join(HERE, 'toc_entries.json'), JSON.stringify(REG, null, 1));

// ------------------------------------------------------------------ document
const footer = () => new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ children: [PageNumber.CURRENT], font: L.FONT, size: 24 })] })] });
const margin = { top: 1440, bottom: 1440, left: 1440, right: 1440 };
const portrait = { width: 11906, height: 16838 };
const dbl = { style: BorderStyle.DOUBLE, size: 6, color: '000000', space: 24 };
const borders = { pageBorders: { display: PageBorderDisplay.ALL_PAGES, offsetFrom: PageBorderOffsetFrom.PAGE, zOrder: PageBorderZOrder.FRONT }, pageBorderTop: dbl, pageBorderBottom: dbl, pageBorderLeft: dbl, pageBorderRight: dbl };
const pageProps = (extra = {}, landscape = false) => ({ page: { size: landscape ? { ...portrait, orientation: PageOrientation.LANDSCAPE } : portrait, margin, borders, ...extra } });

const sections = [
  // cover, certificates, acknowledgement and the table of contents carry no page numbers
  { properties: pageProps(), children: [...cover, L.pageBreak(), ...bonafide, L.pageBreak(), ...viva, L.pageBreak(), ...ack, L.pageBreak(), ...tocPage] },
  // abstract and the three lists: roman numerals i, ii, iii, iv
  { properties: pageProps({ pageNumbers: { start: 1, formatType: NumberFormat.LOWER_ROMAN } }), footers: { default: footer() },
    children: [...abstract, L.pageBreak(), ...lof, L.pageBreak(), ...lot, L.pageBreak(), ...abbr] },
];
blocks.forEach((b, i) => sections.push({
  properties: pageProps(i === 0 ? { pageNumbers: { start: 1, formatType: NumberFormat.DECIMAL } } : {}, b.landscape),
  footers: { default: footer() }, children: b.children,
}));

const numLevel = (fmt, text) => ({ level: 0, format: fmt, text, alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 720, hanging: 360 } } } });
const doc = new Document({
  creator: NAME, title: `${TITLE} - Project Report`,
  styles: { default: { document: { run: { font: L.FONT, size: 24 } } } },
  numbering: { config: [
    { reference: 'bul', levels: [{ level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 720, hanging: 360 } } } },
      { level: 1, format: LevelFormat.BULLET, text: '–', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 1080, hanging: 360 } } } }] },
    ...['num', 'num1', 'num2', 'num3'].map((ref) => ({ reference: ref, levels: [numLevel(LevelFormat.DECIMAL, '%1.')] })),
  ] },
  sections,
});

const OUT = path.join(HERE, 'PredictiveX_Project_Report.docx');
Packer.toBuffer(doc).then((buf) => { fs.writeFileSync(OUT, buf); console.log('written', OUT, (buf.length / 1048576).toFixed(1) + ' MB', 'sections', sections.length); });
