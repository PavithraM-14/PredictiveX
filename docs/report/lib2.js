// Formatting helpers (version 3: layout modelled on the department's sample report).
// Times New Roman 12, A4, 1 inch margins, justified body, 1.5 line spacing, double-line page border.
const fs = require('fs');
const {
  Paragraph, TextRun, Table, TableRow, TableCell, ImageRun, AlignmentType, WidthType, BorderStyle, ShadingType, PageBreak, VerticalAlign,
} = require('docx');

const FONT = 'Times New Roman';
const CODE_FONT = 'Courier New';
const W = 9026; // content width: A4 (11906) - 2 x 1440

const r = (text, o = {}) => new TextRun({ text, font: FONT, size: 24, ...o });
const body = (children, o = {}) => new Paragraph({
  alignment: AlignmentType.JUSTIFIED, spacing: { line: 360, after: 120 }, ...o,
  children: Array.isArray(children) ? children : [r(children)],
});
const P = (text, o) => body(text, o);
const bullet = (text, level = 0) => new Paragraph({
  numbering: { reference: 'bul', level }, alignment: AlignmentType.JUSTIFIED, spacing: { line: 360, after: 40 },
  children: Array.isArray(text) ? text : [r(text)],
});
// bullet whose first words are bold (the style of the sample report): lead + rest
const bulletLead = (lead, rest) => bullet([r(lead, { bold: true }), r(' ' + rest)]);
const numbered = (text, ref = 'num') => new Paragraph({
  numbering: { reference: ref, level: 0 }, alignment: AlignmentType.JUSTIFIED, spacing: { line: 360, after: 40 },
  children: Array.isArray(text) ? text : [r(text)],
});
const numberedLead = (lead, rest, ref) => numbered([r(lead, { bold: true }), r(' ' + rest)], ref);
const blank = (n = 1) => Array.from({ length: n }, () => new Paragraph({ spacing: { after: 0, line: 276 }, children: [] }));
const pageBreak = () => new Paragraph({ children: [new PageBreak()] });

// registry of headings / captions for the contents tables (filled while the content is built)
const REG = { chapters: [], sections: [], figures: [], tables: [] };

const chapterHead = (no, title) => {
  REG.chapters.push({ key: `CHAPTER ${no}`, title });
  return [
    new Paragraph({ pageBreakBefore: true, alignment: AlignmentType.CENTER, spacing: { before: 0, after: 60 }, keepNext: true, children: [r(`CHAPTER ${no}`, { bold: true, size: 32 })] }),
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 360 }, keepNext: true, children: [r(title.toUpperCase(), { bold: true, size: 32 })] }),
  ];
};
// section heading: "1.1 Project Overview" (title case, bold 14 pt)
const H2 = (num, title) => {
  REG.sections.push({ key: `${num} ${title}`, level: 2 });
  return new Paragraph({ spacing: { before: 280, after: 140, line: 276 }, keepNext: true, outlineLevel: 1, children: [r(`${num} ${title}`, { bold: true, size: 28 })] });
};
// bold run-in sub-heading without a number ("Functional requirements"), as in the sample report
const H3 = (title) => new Paragraph({ spacing: { before: 200, after: 100, line: 276 }, keepNext: true, outlineLevel: 2, children: [r(title, { bold: true })] });
const H1plain = (title, registerAs, sub) => {
  if (registerAs) REG.chapters.push({ key: registerAs, title: '' });
  return [
    new Paragraph({ pageBreakBefore: true, alignment: AlignmentType.CENTER, spacing: { after: sub ? 60 : 300 }, keepNext: true, outlineLevel: 0, children: [r(title, { bold: true, size: 32 })] }),
    ...(sub ? [new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 300 }, keepNext: true, children: [r(sub, { bold: true, size: 28 })] })] : []),
  ];
};

// ---- captions: "Figure 3.1 System architecture" below the figure, "Table 1.1 Title" above the table (no colon)
const figCaption = (id, text) => {
  REG.figures.push({ key: `Figure ${id} `, title: text, id });
  return new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 60, after: 240, line: 276 }, children: [r(`Figure ${id} ${text}`, { bold: true })] });
};
const tabCaption = (id, text) => {
  REG.tables.push({ key: `Table ${id} `, title: text, id });
  return new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 160, after: 80, line: 276 }, keepNext: true, children: [r(`Table ${id} ${text}`, { bold: true })] });
};

// ---- images
function pngSize(file) {
  const b = fs.readFileSync(file);
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), data: b };
}
function jpgSize(file) {
  const b = fs.readFileSync(file);
  let i = 2;
  while (i < b.length) {
    if (b[i] !== 0xff) { i += 1; continue; }
    const m = b[i + 1];
    if (m >= 0xc0 && m <= 0xc3) return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7), data: b };
    i += 2 + b.readUInt16BE(i + 2);
  }
  throw new Error('jpeg size');
}
function image(file, { maxW = 590, maxH = 700, type = 'png', natural = true, alt = '' } = {}) {
  const s = type === 'png' ? pngSize(file) : jpgSize(file);
  let w = s.w, h = s.h;
  if (file.includes('img')) { w = s.w / 3; h = s.h / 3; } // diagrams are rendered at 3x
  if (!natural) { w = maxW; h = maxW * s.h / s.w; }
  const k = Math.min(1, maxW / w, maxH / h);
  w = Math.round(w * k); h = Math.round(h * k);
  return new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 120, after: 40 }, keepNext: true,
    children: [new ImageRun({ type, data: s.data, transformation: { width: w, height: h }, altText: { title: alt, description: alt, name: alt } })] });
}

// ---- tables (grid, grey header)
const border = { style: BorderStyle.SINGLE, size: 4, color: '000000' };
const borders = { top: border, bottom: border, left: border, right: border };
function cell(content, width, o = {}) {
  const paras = (Array.isArray(content) ? content : [content]).map((c) => (typeof c === 'string'
    ? new Paragraph({ alignment: o.align || AlignmentType.LEFT, keepNext: !!o.keep, spacing: { after: 20, before: 20, line: 252 }, children: [r(c, { size: o.size || 24, bold: o.bold })] })
    : c));
  return new TableCell({ width: { size: width, type: WidthType.DXA }, borders, verticalAlign: o.valign || VerticalAlign.CENTER,
    shading: o.fill ? { type: ShadingType.CLEAR, fill: o.fill, color: 'auto' } : undefined, margins: { top: 50, bottom: 50, left: 100, right: 100 }, columnSpan: o.span, children: paras });
}
function table(widths, header, rows, o = {}) {
  const sum = widths.reduce((a, b) => a + b, 0);
  const together = o.keep !== undefined ? o.keep : rows.length <= 14; // short tables are kept on one page
  return new Table({
    width: { size: sum, type: WidthType.DXA }, columnWidths: widths, alignment: AlignmentType.CENTER,
    rows: [
      new TableRow({ tableHeader: true, cantSplit: true, children: header.map((h, i) => cell(h, widths[i], { bold: true, fill: 'D9D9D9', align: AlignmentType.CENTER, keep: true })) }),
      ...rows.map((row, ri) => new TableRow({ cantSplit: true, children: row.map((c, i) => cell(c, widths[i], { align: o.align && o.align[i], keep: together && ri < rows.length - 1 })) })),
    ],
  });
}

// ---- code box: one shaded, bordered cell; every source line is its own paragraph so indentation is preserved
function codeBox(code, o = {}) {
  const size = o.size || 16;
  const lines = String(code).replace(/\t/g, '    ').replace(/\s+$/g, '').split('\n');
  const paras = lines.map((l) => new Paragraph({ spacing: { after: 0, before: 0, line: Math.round(size * 12.2) },
    children: [new TextRun({ text: l.length ? l : ' ', font: CODE_FONT, size, preserveSpace: true })] }));
  const b = { style: BorderStyle.SINGLE, size: 6, color: '7F7F7F' };
  return new Table({
    width: { size: o.width || W, type: WidthType.DXA }, columnWidths: [o.width || W], alignment: AlignmentType.CENTER,
    rows: [new TableRow({ children: [new TableCell({ width: { size: o.width || W, type: WidthType.DXA }, borders: { top: b, bottom: b, left: b, right: b },
      shading: { type: ShadingType.CLEAR, fill: 'F5F5F5', color: 'auto' }, margins: { top: 90, bottom: 90, left: 140, right: 100 }, children: paras })] })],
  });
}
const codeCaption = (text) => new Paragraph({ spacing: { before: 140, after: 60, line: 276 }, keepNext: true, children: [r(text, { bold: true })] });
const afterCode = () => new Paragraph({ spacing: { after: 100 }, children: [] });

// ---- algorithm box (serif, numbered steps) as in the sample report
function algoBox(title, steps) {
  const b = { style: BorderStyle.SINGLE, size: 6, color: '404040' };
  const paras = [new Paragraph({ spacing: { after: 60, line: 276 }, children: [r(title, { bold: true })] }),
    ...steps.map((t, i) => new Paragraph({ spacing: { after: 30, line: 276 }, indent: { left: 360, hanging: 360 }, alignment: AlignmentType.JUSTIFIED,
      children: [r(`${i + 1}.\t${t}`)], tabStops: [{ type: 'left', position: 360 }] }))];
  return new Table({ width: { size: W, type: WidthType.DXA }, columnWidths: [W], alignment: AlignmentType.CENTER,
    rows: [new TableRow({ children: [new TableCell({ width: { size: W, type: WidthType.DXA }, borders: { top: b, bottom: b, left: b, right: b },
      shading: { type: ShadingType.CLEAR, fill: 'FAFAFA', color: 'auto' }, margins: { top: 100, bottom: 100, left: 160, right: 140 }, children: paras })] })] });
}

module.exports = {
  FONT, CODE_FONT, W, r, body, P, bullet, bulletLead, numbered, numberedLead, blank, pageBreak, REG, chapterHead, H2, H3, H1plain, figCaption, tabCaption,
  image, table, cell, codeBox, codeCaption, afterCode, algoBox, pngSize, jpgSize,
};
