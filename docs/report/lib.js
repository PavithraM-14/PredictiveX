// Formatting helpers for the project report (Times New Roman 12, A4, 1 inch margins, justified body, 1.5 line spacing).
const fs = require('fs');
const {
  Paragraph, TextRun, Table, TableRow, TableCell, ImageRun, AlignmentType, WidthType, BorderStyle, ShadingType, PageBreak, TabStopType, LeaderType,
  VerticalAlign, HeightRule,
} = require('docx');

const FONT = 'Times New Roman';
const CODE_FONT = 'Courier New';
const W = 9026; // content width: A4 (11906) - 2 x 1440
const LANDSCAPE_W = 13958; // 16838 - 2880

const r = (text, o = {}) => new TextRun({ text, font: FONT, size: 24, ...o });
const body = (children, o = {}) => new Paragraph({
  alignment: AlignmentType.JUSTIFIED, spacing: { line: 360, after: 120 }, ...o,
  children: Array.isArray(children) ? children : [r(children)],
});
const P = (text, o) => body(text, o);
const rich = (...parts) => body(parts.map((p) => (typeof p === 'string' ? r(p) : r(p.t, p))));
const bullet = (text, level = 0) => new Paragraph({
  numbering: { reference: 'bul', level }, alignment: AlignmentType.JUSTIFIED, spacing: { line: 360, after: 40 },
  children: Array.isArray(text) ? text : [r(text)],
});
const numbered = (text, ref = 'num') => new Paragraph({
  numbering: { reference: ref, level: 0 }, alignment: AlignmentType.JUSTIFIED, spacing: { line: 360, after: 40 },
  children: Array.isArray(text) ? text : [r(text)],
});
const blank = (n = 1) => Array.from({ length: n }, () => new Paragraph({ spacing: { after: 0, line: 276 }, children: [] }));
const center = (text, o = {}) => new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 120, line: 276 }, children: [r(text, o)] });
const pageBreak = () => new Paragraph({ children: [new PageBreak()] });

// registry of headings / captions for the table of contents (filled while the content is built)
const REG = { chapters: [], sections: [], figures: [], tables: [] };

const chapterHead = (no, title) => {
  REG.chapters.push({ key: `CHAPTER ${no}`, title });
  return [
    new Paragraph({ pageBreakBefore: true, alignment: AlignmentType.CENTER, spacing: { before: 0, after: 60 }, keepNext: true, children: [r(`CHAPTER ${no}`, { bold: true, size: 32 })] }),
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 360 }, keepNext: true, children: [r(title, { bold: true, size: 32 })] }),
  ];
};
const H2 = (num, title) => {
  REG.sections.push({ key: `${num} ${title.toUpperCase()}`, level: 2 });
  return new Paragraph({ spacing: { before: 280, after: 140, line: 276 }, keepNext: true, outlineLevel: 1, children: [r(`${num} ${title.toUpperCase()}`, { bold: true, size: 28 })] });
};
const H3 = (num, title) => {
  REG.sections.push({ key: `${num} ${title}`, level: 3 });
  return new Paragraph({ spacing: { before: 200, after: 100, line: 276 }, keepNext: true, outlineLevel: 2, children: [r(`${num} ${title}`, { bold: true, size: 24 })] });
};
const H1plain = (title, registerAs) => {
  if (registerAs) REG.chapters.push({ key: registerAs, title: '' });
  return [new Paragraph({ pageBreakBefore: true, alignment: AlignmentType.CENTER, spacing: { after: 300 }, keepNext: true, outlineLevel: 0, children: [r(title, { bold: true, size: 32 })] })];
};

// ---- captions
const figCaption = (id, text) => {
  REG.figures.push({ key: `Figure ${id}:`, title: text, id });
  return new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 60, after: 240, line: 276 }, children: [r(`Figure ${id}: ${text}`, { bold: true, size: 24 })] });
};
const tabCaption = (id, text) => {
  REG.tables.push({ key: `Table ${id}:`, title: text, id });
  return new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 160, after: 80, line: 276 }, keepNext: true, children: [r(`Table ${id}: ${text}`, { bold: true, size: 24 })] });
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
// natural size at `dpi` (so small diagrams keep readable text), but never wider than maxW px / taller than maxH px
function image(file, { maxW = 590, maxH = 700, dpi = 96, type = 'png', natural = true, alt = '' } = {}) {
  const s = type === 'png' ? pngSize(file) : jpgSize(file);
  let w = s.w, h = s.h;
  if (file.includes('img')) { w = s.w / 3; h = s.h / 3; } // diagrams are rendered at 3x
  if (!natural) { w = maxW; h = maxW * s.h / s.w; }
  const k = Math.min(1, maxW / w, maxH / h);
  w = Math.round(w * k); h = Math.round(h * k);
  return new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 120, after: 40 }, keepNext: true,
    children: [new ImageRun({ type, data: s.data, transformation: { width: w, height: h }, altText: { title: alt, description: alt, name: alt } })] });
}

// ---- tables
const border = { style: BorderStyle.SINGLE, size: 4, color: '000000' };
const borders = { top: border, bottom: border, left: border, right: border };
function cell(content, width, o = {}) {
  const paras = (Array.isArray(content) ? content : [content]).map((c) => (typeof c === 'string'
    ? new Paragraph({ alignment: o.align || AlignmentType.LEFT, spacing: { after: 20, before: 20, line: 252 }, children: [r(c, { size: o.size || 24, bold: o.bold })] })
    : c));
  return new TableCell({ width: { size: width, type: WidthType.DXA }, borders, verticalAlign: o.valign || VerticalAlign.CENTER,
    shading: o.fill ? { type: ShadingType.CLEAR, fill: o.fill, color: 'auto' } : undefined, margins: { top: 50, bottom: 50, left: 100, right: 100 }, columnSpan: o.span, children: paras });
}
function table(widths, header, rows, o = {}) {
  const sum = widths.reduce((a, b) => a + b, 0);
  return new Table({
    width: { size: sum, type: WidthType.DXA }, columnWidths: widths, alignment: AlignmentType.CENTER,
    rows: [
      new TableRow({ tableHeader: true, cantSplit: true, children: header.map((h, i) => cell(h, widths[i], { bold: true, fill: 'D9D9D9', align: AlignmentType.CENTER })) }),
      ...rows.map((row) => new TableRow({ cantSplit: true, children: row.map((c, i) => cell(c, widths[i], { align: o.align && o.align[i] })) })),
    ],
  });
}

// ---- code box: one shaded, bordered cell; every source line is its own paragraph so indentation is preserved
function codeBox(code, o = {}) {
  const size = o.size || 16;
  const lines = String(code).replace(/\t/g, '    ').replace(/\s+$/g, '').split('\n');
  const paras = lines.map((l) => new Paragraph({ spacing: { after: 0, before: 0, line: Math.round(size * 12.2) }, keepLines: false,
    children: [new TextRun({ text: l.length ? l : ' ', font: CODE_FONT, size, preserveSpace: true })] }));
  const b = { style: BorderStyle.SINGLE, size: 6, color: '7F7F7F' };
  const box = new Table({
    width: { size: o.width || W, type: WidthType.DXA }, columnWidths: [o.width || W], alignment: AlignmentType.CENTER,
    rows: [new TableRow({ children: [new TableCell({ width: { size: o.width || W, type: WidthType.DXA }, borders: { top: b, bottom: b, left: b, right: b },
      shading: { type: ShadingType.CLEAR, fill: 'F5F5F5', color: 'auto' }, margins: { top: 90, bottom: 90, left: 140, right: 100 }, children: paras })] })],
  });
  return box;
}
const codeCaption = (text) => new Paragraph({ spacing: { before: 140, after: 60, line: 276 }, keepNext: true, children: [r(text, { bold: true, size: 24 })] });
const afterCode = () => new Paragraph({ spacing: { after: 100 }, children: [] });

// ---- dotted TOC line: text, tab with dot leader, page
function tocLine(text, page, { indent = 0, bold = false } = {}) {
  return new Paragraph({
    tabStops: [{ type: TabStopType.RIGHT, position: W, leader: LeaderType.DOT }], spacing: { after: 36, line: 264 }, indent: { left: indent },
    children: [r(text, { bold, size: 24 }), new TextRun({ text: `\t${page}`, font: FONT, size: 24 })],
  });
}

module.exports = {
  FONT, CODE_FONT, W, LANDSCAPE_W, r, body, P, rich, bullet, numbered, blank, center, pageBreak, REG, chapterHead, H2, H3, H1plain, figCaption, tabCaption,
  image, table, cell, codeBox, codeCaption, afterCode, tocLine, pngSize, jpgSize,
};
