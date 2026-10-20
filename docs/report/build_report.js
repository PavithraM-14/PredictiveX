// Builds PredictiveX_Project_Report.docx (Easwari Engineering College project report format).
//   node docs/report/build_report.js          (run again after compute_pages.py so the table of contents shows page numbers)
const fs = require('fs');
const path = require('path');
const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, ImageRun, Header, Footer, AlignmentType, PageNumber, NumberFormat, WidthType, BorderStyle,
  LevelFormat, PageOrientation, VerticalAlign,
} = require('docx');
const L = require('./lib');
const buildBody = require('./content_body');
const { r, P, center, blank, tocLine, REG, W } = L;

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

const logo = (w) => {
  const s = L.jpgSize(LOGO);
  return new ImageRun({ type: 'jpg', data: s.data, transformation: { width: w, height: Math.round(w * s.h / s.w) }, altText: { title: 'logo', description: 'college logo', name: 'logo' } });
};
const c = (text, o = {}) => new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: o.before || 0, after: o.after ?? 120, line: 300 }, children: [r(text, { size: o.size || 24, bold: o.bold, italics: o.italics })] });
const noB = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
const noBorders = { top: noB, bottom: noB, left: noB, right: noB };

function collegeHeader() {
  return new Table({
    width: { size: W, type: WidthType.DXA }, columnWidths: [1500, W - 1500], borders: { top: noB, bottom: noB, left: noB, right: noB, insideHorizontal: noB, insideVertical: noB },
    rows: [new TableRow({ children: [
      new TableCell({ width: { size: 1500, type: WidthType.DXA }, borders: noBorders, children: [new Paragraph({ children: [logo(80)] })] }),
      new TableCell({ width: { size: W - 1500, type: WidthType.DXA }, borders: noBorders, verticalAlign: VerticalAlign.CENTER, children: [
        c('EASWARI ENGINEERING COLLEGE', { bold: true, size: 32, after: 20 }), c('(AN AUTONOMOUS INSTITUTION) – RAMAPURAM, CHENNAI', { size: 20 })] }),
    ] })],
  });
}
function signatureRow(left, right, sub) {
  return new Table({
    width: { size: W, type: WidthType.DXA }, columnWidths: [W / 2, W / 2], borders: { top: noB, bottom: noB, left: noB, right: noB, insideHorizontal: noB, insideVertical: noB },
    rows: [new TableRow({ children: [left, right].map((t) => new TableCell({ width: { size: W / 2, type: WidthType.DXA }, borders: noBorders, children: [
      new Paragraph({ spacing: { after: 0 }, children: [r('______________________', { size: 24 })] }),
      new Paragraph({ spacing: { after: 0 }, children: [r(t, { bold: true })] }),
      ...(sub ? [new Paragraph({ spacing: { after: 0 }, children: [r(sub, { size: 24 })] })] : []),
    ] })) })],
  });
}

// ------------------------------------------------------------------ cover
const cover = [
  ...blank(1),
  c(TITLE, { bold: true, size: 32, after: 480, before: 120 }),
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

// ------------------------------------------------------------------ certificates, abstract, acknowledgement
const certBody = (t) => new Paragraph({ alignment: AlignmentType.JUSTIFIED, spacing: { line: 480, after: 120 }, indent: { firstLine: 720 }, children: t });
const bonafide = [
  collegeHeader(), ...blank(1),
  c('BONAFIDE CERTIFICATE', { bold: true, size: 28, after: 360, before: 240 }),
  certBody([r('Certified that this mini project report titled '), r(`“${TITLE}”`, { bold: true }), r(' is the Bonafide work of '), r(`“${NAME} (${REG_NO})”`, { bold: true }),
    r(', who carried out the project work under my supervision.')]),
  ...blank(10),
  signatureRow('HEAD OF THE DEPARTMENT', 'SUPERVISOR', `Department of ${DEPT_TC}`),
];
const viva = [
  collegeHeader(), ...blank(1),
  c('Certificate of Viva-voce-Examination', { bold: true, size: 28, after: 360, before: 240 }),
  certBody([r('This is to certify that the Viva Voce Examination of the Project Work entitled '), r(`“${TITLE}”`, { bold: true }), r(' submitted by '),
    r(`${NAME} (Reg. No. ${REG_NO})`, { bold: true }), r(` in partial fulfillment of the requirements for the award of the degree of Bachelor of Engineering in ${DEPT_TC} was conducted on ____________ (Date) in the Department of ${DEPT_TC}, Easwari Engineering College, Ramapuram – Chennai.`)]),
  ...blank(6),
  new Table({
    width: { size: W, type: WidthType.DXA }, columnWidths: [W / 2, W / 2], borders: { top: noB, bottom: noB, left: noB, right: noB, insideHorizontal: noB, insideVertical: noB },
    rows: [new TableRow({ children: ['Internal Examiner', 'External Examiner'].map((t) => new TableCell({ width: { size: W / 2, type: WidthType.DXA }, borders: noBorders, children: [
      new Paragraph({ spacing: { after: 160 }, children: [r(t, { bold: true })] }),
      ...['Name : ', 'Designation : ', 'Address : '].map((x) => new Paragraph({ spacing: { after: 160, line: 300 }, children: [r(x, { size: 22 })] })),
    ] })) })],
  }),
  ...blank(4),
  new Paragraph({ spacing: { after: 0 }, children: [r('Date:', { size: 24 })] }),
];
const abstract = [
  c('ABSTRACT', { bold: true, size: 28, after: 300, before: 120 }),
  L.body('Unexpected equipment failures cause production losses, unplanned downtime and higher maintenance costs, yet most plants still repair machines after they fail or service them on a fixed calendar. Machines generate large volumes of sensor data, but traditional monitoring cannot analyse it in real time, explain what is going wrong or say how much useful life remains. This project presents PredictiveX, a full stack AI-driven predictive maintenance platform that addresses these gaps.'),
  L.body('PredictiveX ingests temperature, vibration, pressure, current, speed and load readings over MQTT or an authenticated REST interface and analyses every machine at each sampling frame. After cleaning and scaling, an Isolation Forest detects abnormal behaviour and a Random Forest (with an optional GRU) predicts the Remaining Useful Life (RUL). A SHAP explainer identifies the sensors that contribute to each alert, a risk engine combines anomaly, RUL and sensor deviation into LOW, MEDIUM, HIGH or CRITICAL risk, and rule-based recommendations suggest what to do. Alerts can be converted into work orders that the administrator assigns to a maintenance engineer, who uses a separate mobile-first application to start and complete them; live updates and notifications are delivered over WebSocket.'),
  L.body(`The system is implemented with FastAPI, SQLAlchemy, MySQL / PostgreSQL, scikit-learn, SHAP and React, with role-based access using JWT, and is deployed with Docker Compose and on Vercel and Render. A total of ${T.backend.length + T.frontend.length + T.live.reduce((a, s) => a + s.checks.length, 0) + T.ui.length + 6} automated test cases passed. On held-out simulated machines the anomaly detector reaches a recall of 99% with about 1.5% false alarms on healthy data, and the RUL model’s error is about four times lower than naive baselines; independent benchmarks on NASA C-MAPSS and the real MetroPT-3 compressor data are reported honestly. The project shows how explainable predictions can be connected directly to maintenance action.`),
  L.body([r('Keywords: ', { bold: true }), r('predictive maintenance, anomaly detection, Remaining Useful Life, Explainable AI, SHAP, FastAPI, React, MQTT, work orders.')]),
];
const ack = [
  c('ACKNOWLEDGEMENT', { bold: true, size: 28, after: 360, before: 120 }),
  L.body([r('I express my sincere gratitude to the Principal '), r('Dr. P. Deiva Sundari', { bold: true }), r(' and the Management of our college for providing me with the opportunity to carry out this project work.')]),
  L.body([r('I convey my heartfelt thanks to the '), r('Head of the Department', { bold: true }), r(`, Department of ${DEPT_TC}, for the continuous encouragement and support.`)]),
  L.body([r('I am extremely thankful to my '), r('Project Guide', { bold: true }), r(`, Department of ${DEPT_TC}, for valuable guidance, suggestions and motivation throughout the completion of this project.`)]),
  L.body(`I would also like to extend my gratitude to all the faculty members of the Department of ${DEPT_TC} for their support.`),
  L.body('Finally, I thank my parents and friends for their constant encouragement and help during the course of this project.'),
];

// ------------------------------------------------------------------ body (also fills the REG registry used by the TOC)
const blocks = buildBody(S, T);

const pg = (map, key) => (map && map[key] !== undefined ? String(map[key]) : '0');
const tocTitle = (t) => c(t, { bold: true, size: 28, after: 240, before: 60 });
const toc = [tocTitle('TABLE OF CONTENTS'),
  new Paragraph({ tabStops: [{ type: 'left', position: 1700 }, { type: 'right', position: W }], spacing: { after: 140 }, children: [r('CHAPTER NO.', { bold: true, size: 24 }), r('\tTITLE', { bold: true, size: 24 }), r('\tPAGE No.', { bold: true, size: 24 })] })];
REG.chapters.forEach((ch) => {
  const label = /^CHAPTER/.test(ch.key) ? `${ch.key}   ${ch.title}` : ch.key;
  toc.push(tocLine(label, pg(PAGES.chapters, ch.key), { bold: true }));
  if (/^CHAPTER/.test(ch.key)) {
    const n = ch.key.split(' ')[1];
    REG.sections.filter((s) => s.level === 2 && s.key.startsWith(`${n}.`)).forEach((s) => toc.push(tocLine(s.key, pg(PAGES.sections, s.key), { indent: 600 })));
  }
});
const lof = [tocTitle('LIST OF FIGURES'), ...REG.figures.map((f) => tocLine(`${f.key.replace(':', '')}  ${f.title}`, pg(PAGES.figures, f.key)))];
const lot = [tocTitle('LIST OF TABLES'), ...REG.tables.map((t) => tocLine(`${t.key.replace(':', '')}  ${t.title}`, pg(PAGES.tables, t.key)))];
fs.writeFileSync(path.join(HERE, 'toc_entries.json'), JSON.stringify(REG, null, 1));

// ------------------------------------------------------------------ document
const footer = (fmt) => new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ children: [PageNumber.CURRENT], font: L.FONT, size: 24 })] })] });
const margin = { top: 1440, bottom: 1440, left: 1440, right: 1440 };
const portrait = { width: 11906, height: 16838 };
const pageProps = (extra = {}, landscape = false) => ({ page: { size: landscape ? { ...portrait, orientation: PageOrientation.LANDSCAPE } : portrait, margin, ...extra } });

const sections = [
  { properties: { ...pageProps({ pageNumbers: { start: 1, formatType: NumberFormat.LOWER_ROMAN } }), titlePage: true },
    footers: { default: footer(), first: new Footer({ children: [new Paragraph({ children: [] })] }) },
    children: [...cover, L.pageBreak(), ...bonafide, L.pageBreak(), ...viva, L.pageBreak(), ...abstract, L.pageBreak(), ...ack, L.pageBreak(), ...toc, L.pageBreak(), ...lof, L.pageBreak(), ...lot] },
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
