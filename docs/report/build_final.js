// Builds PredictiveX_Project_Report.docx in the Easwari Engineering College format, with the department's finalised table of contents.
//   node docs/report/build_final.js     (run again after compute_final.py so the contents tables show the page numbers)
const fs = require('fs');
const path = require('path');
const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, ImageRun, Footer, AlignmentType, PageNumber, NumberFormat, WidthType, BorderStyle,
  LevelFormat, PageOrientation, VerticalAlign,
} = require('docx');
const L = require('./lib');
const buildBody = require('./content_final');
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
const VIVA_DATE = '21/10/2026';

const logo = (w) => {
  const s = L.jpgSize(LOGO);
  return new ImageRun({ type: 'jpg', data: s.data, transformation: { width: w, height: Math.round(w * s.h / s.w) }, altText: { title: 'logo', description: 'college logo', name: 'logo' } });
};
const c = (text, o = {}) => new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: o.before || 0, after: o.after ?? 120, line: 300 }, children: [r(text, { size: o.size || 24, bold: o.bold, italics: o.italics })] });
const noB = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
const noBorders = { top: noB, bottom: noB, left: noB, right: noB };
const noTable = { top: noB, bottom: noB, left: noB, right: noB, insideHorizontal: noB, insideVertical: noB };
const line = (t, o = {}) => new Paragraph({ spacing: { after: o.after ?? 40, line: 276 }, children: [r(t, { bold: o.bold })] });

// college header as in the department's certificate: centred logo, college name, then the certificate title
const collegeHeader = () => [
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 60 }, children: [logo(84)] }),
  c('EASWARI ENGINEERING COLLEGE', { bold: true, size: 30, after: 60 }),
];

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
  c('(AN AUTONOMOUS INSTITUTION) – AFFILIATED TO ANNA UNIVERSITY, CHENNAI', { bold: true, size: 22, after: 360 }),
  c(WHEN, { bold: true, size: 28 }),
];

// ------------------------------------------------------------------ certificates
const certBody = (t) => new Paragraph({ alignment: AlignmentType.JUSTIFIED, spacing: { line: 480, after: 120 }, indent: { firstLine: 720 }, children: t });
const bonafide = [
  ...collegeHeader(),
  c('BONAFIDE CERTIFICATE', { bold: true, size: 26, after: 360, before: 120 }),
  certBody([r('Certified that this project report titled '), r(`“${TITLE}”`, { bold: true }), r(' is the Bonafide work of '), r(`“${NAME} (${REG_NO})”`, { bold: true }),
    r(', who carried out the project work under my supervision.')]),
  ...L.blank(9),
  new Table({
    width: { size: W, type: WidthType.DXA }, columnWidths: [5000, W - 5000], borders: noTable,
    rows: [new TableRow({ children: [
      new TableCell({ width: { size: 5000, type: WidthType.DXA }, borders: noBorders, children: [line('HEAD OF THE DEPARTMENT', { bold: true, after: 60 }), line('Dr. Cloudin'), line('Easwari Engineering College'), line('Ramapuram – 600089')] }),
      new TableCell({ width: { size: W - 5000, type: WidthType.DXA }, borders: noBorders, children: [line('SUPERVISOR', { bold: true, after: 60 }), line('Nagamani Segalla'), line('Easwari Engineering College'), line('Ramapuram – 600089')] }),
    ] })],
  }),
];
const viva = [
  ...collegeHeader(),
  c('Certificate of Viva-voce-Examination', { bold: true, size: 26, after: 360, before: 120 }),
  certBody([r('This is to certify that the Viva Voce Examination of the Project Work entitled '), r(`“${TITLE}”`, { bold: true }), r(' submitted by '),
    r(`${NAME} (Reg. No. ${REG_NO})`, { bold: true }), r(` in partial fulfillment of the requirements for the award of the degree of Bachelor of Engineering in ${DEPT_TC} was conducted on `),
    r(VIVA_DATE, { bold: true }), r(` (Date) in the Department of ${DEPT_TC}, Easwari Engineering College, Ramapuram – Chennai.`)]),
  ...L.blank(6),
  new Table({
    width: { size: W, type: WidthType.DXA }, columnWidths: [W / 2, W / 2], borders: noTable,
    rows: [new TableRow({ children: [
      new TableCell({ width: { size: W / 2, type: WidthType.DXA }, borders: noBorders, children: [new Paragraph({ children: [] })] }),
      new TableCell({ width: { size: W / 2, type: WidthType.DXA }, borders: noBorders, children: [
        new Paragraph({ spacing: { after: 160 }, children: [r('Internal Examiner', { bold: true })] }),
        ...['Name : ', 'Designation : ', 'Address : '].map((x) => new Paragraph({ spacing: { after: 160, line: 300 }, children: [r(x)] })),
      ] }),
    ] })],
  }),
  ...L.blank(4),
  new Paragraph({ spacing: { after: 0 }, children: [r('Date: ', { size: 24 }), r(VIVA_DATE, { bold: true })] }),
];

// ------------------------------------------------------------------ acknowledgement and abstract
const ack = [
  c('ACKNOWLEDGEMENT', { bold: true, size: 28, after: 360, before: 120 }),
  L.body([r('I express my sincere gratitude to the Principal '), r('Dr. P. Deiva Sundari', { bold: true }), r(' and the Management of our college for providing me with the opportunity to carry out this project work.')]),
  L.body([r('I convey my heartfelt thanks to the '), r('Head of the Department', { bold: true }), r(`, Department of ${DEPT_TC}, for the continuous encouragement and support.`)]),
  L.body([r('I am extremely thankful to my '), r('Project Guide', { bold: true }), r(`, Department of ${DEPT_TC}, for valuable guidance, suggestions and motivation throughout the completion of this project.`)]),
  L.body(`I would also like to extend my gratitude to all the faculty members of the Department of ${DEPT_TC} for their support.`),
  L.body('Finally, I thank my parents and friends for their constant encouragement and help during the course of this project.'),
];
const nCases = T.backend.length + T.frontend.length + T.live.reduce((a, s) => a + s.checks.length, 0) + T.ui.length + 6;
const abstract = [
  c('ABSTRACT', { bold: true, size: 28, after: 300, before: 60 }),
  L.body('Unexpected equipment failures cause production losses, unplanned downtime and higher maintenance costs, yet most plants still repair machines after they fail or service them on a fixed calendar. Machines generate large volumes of sensor data, but traditional monitoring cannot analyse it in real time, explain what is going wrong or say how much useful life remains. This project presents PredictiveX, a full stack AI-driven predictive maintenance platform that addresses these gaps.'),
  L.body('PredictiveX ingests temperature, vibration, pressure, current, speed and load readings over MQTT or an authenticated REST interface and analyses every machine at each sampling frame. After cleaning and scaling, an Isolation Forest detects abnormal behaviour and a Random Forest (with an optional GRU) predicts the Remaining Useful Life (RUL). A SHAP explainer identifies the sensors that contribute to each alert, a risk engine combines anomaly, RUL and sensor deviation into LOW, MEDIUM, HIGH or CRITICAL risk, and rule-based recommendations suggest what to do. Alerts can be converted into work orders that the administrator assigns to a maintenance engineer, who uses a separate mobile-first application to start and complete them; live updates and notifications are delivered over WebSocket.'),
  L.body(`The system is implemented with FastAPI, SQLAlchemy, MySQL / PostgreSQL, scikit-learn, SHAP and React, with role-based access using JWT, and is deployed with Docker Compose and on Vercel and Render. A total of ${nCases} automated test cases passed. On held-out simulated machines the anomaly detector reaches a recall of 99% with about 1.5% false alarms on healthy data, and the RUL model’s error is about four times lower than naive baselines; independent benchmarks on NASA C-MAPSS and the real MetroPT-3 compressor data are reported honestly.`),
  L.body([r('Keywords: ', { bold: true }), r('predictive maintenance, anomaly detection, Remaining Useful Life, Explainable AI, SHAP, FastAPI, React, MQTT, work orders.')]),
];

// ------------------------------------------------------------------ body (also fills the REG registry used by the contents tables)
const blocks = buildBody(S, T);

const pg = (map, key) => (map && map[key] !== undefined ? String(map[key]) : '0');
const tableTitle = (t) => c(t, { bold: true, size: 28, after: 240, before: 60 });
const ctr = AlignmentType.CENTER;
const bd = { style: BorderStyle.SINGLE, size: 4, color: '000000' };
const gridTable = (widths, header, rows, boldRows = new Set()) => {
  // compact grid: 12 pt text, fixed row height, so the whole contents list stays on one page
  const mk = (txt, w, o = {}) => new TableCell({
    width: { size: w, type: WidthType.DXA }, borders: { top: bd, bottom: bd, left: bd, right: bd }, verticalAlign: VerticalAlign.CENTER,
    shading: o.fill ? { type: 'clear', fill: o.fill, color: 'auto' } : undefined, margins: { top: 10, bottom: 10, left: 100, right: 100 },
    children: [new Paragraph({ alignment: o.align, spacing: { before: 0, after: 0, line: 240 }, children: [r(txt, { bold: o.bold })] })],
  });
  const h = { value: 335, rule: 'atLeast' };
  return new Table({
    width: { size: widths.reduce((a, b) => a + b, 0), type: WidthType.DXA }, columnWidths: widths, alignment: AlignmentType.CENTER,
    rows: [
      new TableRow({ tableHeader: true, cantSplit: true, height: h, children: header.map((x, i) => mk(x, widths[i], { bold: true, fill: 'D9D9D9', align: ctr })) }),
      ...rows.map((row, ri) => new TableRow({ cantSplit: true, height: h, children: row.map((x, i) => mk(x, widths[i], { bold: boldRows.has(ri), align: i === 1 ? AlignmentType.LEFT : ctr })) })),
    ],
  });
};

// Table of contents exactly as finalised by the department (S. No. / Contents / Page No.)
const TOC = [
  ['1', 'Abstract', pg(PAGES.front, 'ABSTRACT'), true],
  ['2', 'List of Figures', pg(PAGES.front, 'LIST OF FIGURES'), true],
  ['3', 'List of Tables', pg(PAGES.front, 'LIST OF TABLES'), true],
  ['4', 'List of Abbreviations', pg(PAGES.front, 'LIST OF ABBREVIATIONS'), true],
  ['5', 'Chapter 1 – Introduction', pg(PAGES.chapters, 'CHAPTER 1'), true],
  ['5.1', 'Project Overview', pg(PAGES.sections, '1.1 PROJECT OVERVIEW')],
  ['5.2', 'Problem Statement', pg(PAGES.sections, '1.2 PROBLEM STATEMENT')],
  ['5.3', 'Objectives of the Project', pg(PAGES.sections, '1.3 OBJECTIVES OF THE PROJECT')],
  ['5.4', 'Scope of the Project', pg(PAGES.sections, '1.4 SCOPE OF THE PROJECT')],
  ['6', 'Chapter 2 – Existing System and Proposed System', pg(PAGES.chapters, 'CHAPTER 2'), true],
  ['6.1', 'Existing System', pg(PAGES.sections, '2.1 EXISTING SYSTEM')],
  ['6.2', 'Limitations of the Existing System', pg(PAGES.sections, '2.2 LIMITATIONS OF THE EXISTING SYSTEM')],
  ['6.3', 'Proposed Solution', pg(PAGES.sections, '2.3 PROPOSED SOLUTION')],
  ['6.4', 'Advantages of the Proposed System', pg(PAGES.sections, '2.4 ADVANTAGES OF THE PROPOSED SYSTEM')],
  ['7', 'Chapter 3 – System Analysis and Design', pg(PAGES.chapters, 'CHAPTER 3'), true],
  ['7.1', 'Hardware and Software Requirements', pg(PAGES.sections, '3.1 HARDWARE AND SOFTWARE REQUIREMENTS')],
  ['7.2', 'System Architecture', pg(PAGES.sections, '3.2 SYSTEM ARCHITECTURE')],
  ['7.3', 'Module Description', pg(PAGES.sections, '3.3 MODULE DESCRIPTION')],
  ['7.4', 'UML Diagrams / Data Flow Diagram', pg(PAGES.sections, '3.4 UML DIAGRAMS / DATA FLOW DIAGRAM')],
  ['7.5', 'Algorithm / Flowchart', pg(PAGES.sections, '3.5 ALGORITHM / FLOWCHART')],
  ['8', 'Chapter 4 – Implementation', pg(PAGES.chapters, 'CHAPTER 4'), true],
  ['8.1', 'Implementation Details', pg(PAGES.sections, '4.1 IMPLEMENTATION DETAILS')],
  ['8.2', 'Module Implementation', pg(PAGES.sections, '4.2 MODULE IMPLEMENTATION')],
  ['8.3', 'Tools and Technologies Used', pg(PAGES.sections, '4.3 TOOLS AND TECHNOLOGIES USED')],
  ['9', 'Chapter 5 – Results and Testing', pg(PAGES.chapters, 'CHAPTER 5'), true],
  ['9.1', 'Screenshots and Outputs', pg(PAGES.sections, '5.1 SCREENSHOTS AND OUTPUTS')],
  ['9.2', 'Testing and Validation', pg(PAGES.sections, '5.2 TESTING AND VALIDATION')],
  ['9.3', 'Results and Discussion', pg(PAGES.sections, '5.3 RESULTS AND DISCUSSION')],
  ['10', 'Chapter 6 – Conclusion and Future Enhancement', pg(PAGES.chapters, 'CHAPTER 6'), true],
  ['10.1', 'Conclusion', pg(PAGES.sections, '6.1 CONCLUSION')],
  ['10.2', 'Future Enhancements', pg(PAGES.sections, '6.2 FUTURE ENHANCEMENTS')],
  ['11', 'References / Bibliography', pg(PAGES.chapters, 'REFERENCES / BIBLIOGRAPHY'), true],
  ['12', 'Appendices (Source Code)', pg(PAGES.chapters, 'APPENDICES (SOURCE CODE)'), true],
];
const bold = new Set(TOC.map((t, i) => (t[3] ? i : -1)).filter((i) => i >= 0));
const tocPage = [tableTitle('TABLE OF CONTENTS'), gridTable([1200, 6026, 1800], ['S. No.', 'Contents', 'Page No.'], TOC.map((t) => [t[0], t[1], t[2]]), bold)];
const lof = [tableTitle('LIST OF FIGURES'), gridTable([1700, 5526, 1800], ['Figure No.', 'Title of the Figure', 'Page No.'], REG.figures.map((x) => [x.key.replace(':', ''), x.title, pg(PAGES.figures, x.key)]))];
const lot = [tableTitle('LIST OF TABLES'), gridTable([1700, 5526, 1800], ['Table No.', 'Title of the Table', 'Page No.'], REG.tables.map((x) => [x.key.replace(':', ''), x.title, pg(PAGES.tables, x.key)]))];
const ABBR = [
  ['API', 'Application Programming Interface'], ['CORS', 'Cross-Origin Resource Sharing'], ['CRUD', 'Create, Read, Update, Delete'], ['CSV', 'Comma-Separated Values'],
  ['DFD', 'Data Flow Diagram'], ['ER', 'Entity-Relationship'], ['GRU', 'Gated Recurrent Unit'], ['HTTP(S)', 'Hypertext Transfer Protocol (Secure)'],
  ['IoT', 'Internet of Things'], ['JSON', 'JavaScript Object Notation'], ['JWT', 'JSON Web Token'], ['MAE', 'Mean Absolute Error'],
  ['ML', 'Machine Learning'], ['MQTT', 'Message Queuing Telemetry Transport'], ['ORM', 'Object-Relational Mapping'], ['RBAC', 'Role-Based Access Control'],
  ['REST', 'Representational State Transfer'], ['RMSE', 'Root Mean Square Error'], ['ROI', 'Return on Investment'], ['ROC-AUC', 'Area Under the Receiver Operating Characteristic Curve'],
  ['RUL', 'Remaining Useful Life'], ['SHAP', 'SHapley Additive exPlanations'], ['SQL', 'Structured Query Language'], ['UI', 'User Interface'], ['UML', 'Unified Modeling Language'], ['XAI', 'Explainable Artificial Intelligence'],
];
const abbr = [tableTitle('LIST OF ABBREVIATIONS'), gridTable([2400, 6626], ['Abbreviation', 'Full Form'], ABBR)];
fs.writeFileSync(path.join(HERE, 'toc_entries.json'), JSON.stringify(REG, null, 1));

// ------------------------------------------------------------------ document
const footer = () => new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ children: [PageNumber.CURRENT], font: L.FONT, size: 24 })] })] });
const margin = { top: 1440, bottom: 1440, left: 1440, right: 1440 };
const portrait = { width: 11906, height: 16838 };
const pageProps = (extra = {}, landscape = false) => ({ page: { size: landscape ? { ...portrait, orientation: PageOrientation.LANDSCAPE } : portrait, margin, ...extra } });

const sections = [
  // cover, certificates, acknowledgement and the table of contents carry no page numbers
  { properties: pageProps(), children: [...cover, L.pageBreak(), ...bonafide, L.pageBreak(), ...viva, L.pageBreak(), ...ack, L.pageBreak(), ...tocPage] },
  // abstract, lists: roman numerals i, ii, iii, iv
  { properties: pageProps({ pageNumbers: { start: 1, formatType: NumberFormat.LOWER_ROMAN } }), footers: { default: footer() },
    children: [...abstract, L.pageBreak(), ...lof, L.pageBreak(), ...lot, L.pageBreak(), ...abbr] },
];
blocks.forEach((b, i) => sections.push({
  properties: pageProps(i === 0 ? { pageNumbers: { start: 1, formatType: NumberFormat.DECIMAL } } : {}, b.landscape),
  footers: { default: footer() }, children: b.children,
}));

const doc = new Document({
  creator: NAME, title: `${TITLE} - Project Report`,
  styles: { default: { document: { run: { font: L.FONT, size: 24 } } } },
  numbering: { config: [
    { reference: 'bul', levels: [{ level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 720, hanging: 360 } } } },
      { level: 1, format: LevelFormat.BULLET, text: '–', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 1080, hanging: 360 } } } }] },
    { reference: 'num', levels: [{ level: 0, format: LevelFormat.DECIMAL, text: '%1.', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 720, hanging: 360 } } } }] },
  ] },
  sections,
});

const OUT = path.join(HERE, 'PredictiveX_Project_Report.docx');
Packer.toBuffer(doc).then((buf) => { fs.writeFileSync(OUT, buf); console.log('written', OUT, (buf.length / 1048576).toFixed(1) + ' MB', 'sections', sections.length); });
