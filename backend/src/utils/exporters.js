// Turns a report (title + sections of columns/rows/totals) into a PDF or an Excel file.
const path = require('path');
const PDFDocument = require('pdfkit');
const ExcelJS = require('exceljs');
const { formatPeso } = require('./money');
const { dateLabel } = require('./labels');

const FONT_DIR = path.join(__dirname, '..', 'assets', 'fonts');
const FONT_REGULAR = path.join(FONT_DIR, 'NotoSans-Regular.ttf');
const FONT_BOLD = path.join(FONT_DIR, 'NotoSans-Bold.ttf');

const generatedText = (report) =>
  `Generated ${new Date(report.generatedAt).toLocaleString('en-PH', { timeZone: 'Asia/Manila' })} (Philippine time)`;

// Text shown in a cell (PDF) or for a text cell (Excel).
function display(value, type) {
  if (value === null || value === undefined || value === '') return '';
  switch (type) {
    case 'money': return Number(value) < 0 ? `-${formatPeso(Math.abs(Number(value)))}` : formatPeso(value);
    case 'date': return dateLabel(value);
    case 'percent': return `${Number(value).toFixed(1)}%`;
    case 'int': return Number(value).toLocaleString('en-PH');
    default: return String(value);
  }
}

const isRight = (type) => ['money', 'int', 'percent'].includes(type);
const WIDE = new Set(['member_name', 'description', 'reason', 'void_reason', 'details', 'item', 'type', 'interest']);
const weight = (c) => {
  if (WIDE.has(c.key)) return 1.8;
  return { money: 1.15, date: 1, int: 0.65, percent: 0.75 }[c.type] || 1.1;
};

// ------------------------------------------------------------------------------------ PDF

// Reports keep the "LoveBank" title; documents such as statements pass their own brand.
const brandOf = (report) => report.brand || 'LoveBank';

function toPdf(report) {
  const brand = brandOf(report);
  const maxCols = Math.max(...report.sections.map((s) => s.columns.length));
  const doc = new PDFDocument({
    size: 'A4',
    layout: maxCols > 6 ? 'landscape' : 'portrait',
    margins: { top: 40, bottom: 48, left: 36, right: 36 },
    bufferPages: true,
    info: { Title: `${brand} - ${report.title}`, Author: brand },
  });
  doc.registerFont('regular', FONT_REGULAR);
  doc.registerFont('bold', FONT_BOLD);

  const chunks = [];
  doc.on('data', (c) => chunks.push(c));
  const done = new Promise((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  const left = doc.page.margins.left;
  const usable = doc.page.width - left - doc.page.margins.right;
  const bottom = () => doc.page.height - doc.page.margins.bottom;

  // Header
  doc.font('bold').fontSize(9).fillColor(report.brandColor || '#047857').text(brand, left, doc.page.margins.top);
  doc.font('bold').fontSize(16).fillColor('#0f172a').text(report.title);
  doc.font('regular').fontSize(9).fillColor('#334155').text(report.filterText || '');
  doc.fillColor('#64748b').text(generatedText(report));
  doc.moveDown(0.6);

  const ROW = 15;
  const pad = 3;

  for (const section of report.sections) {
    const weights = section.columns.map(weight);
    const total = weights.reduce((a, b) => a + b, 0);
    const widths = weights.map((w) => (w / total) * usable);

    if (doc.y + 40 > bottom()) doc.addPage();
    doc.font('bold').fontSize(11).fillColor('#0f172a').text(section.title, left, doc.y);
    if (section.note) doc.font('regular').fontSize(8).fillColor('#64748b').text(section.note, { width: usable });
    doc.moveDown(0.3);

    const drawRow = (cells, { header = false, bold = false, shade = false } = {}) => {
      if (doc.y + ROW > bottom()) {
        doc.addPage();
        if (!header) drawRow(section.columns.map((c) => c.label), { header: true });
      }
      const y = doc.y;
      if (header) doc.rect(left, y, usable, ROW).fill('#e2e8f0');
      else if (shade) doc.rect(left, y, usable, ROW).fill('#f8fafc');
      if (bold && !header) doc.moveTo(left, y).lineTo(left + usable, y).lineWidth(0.8).stroke('#334155');
      let x = left;
      doc.font(header || bold ? 'bold' : 'regular').fontSize(header ? 7.5 : 8).fillColor('#0f172a');
      cells.forEach((text, i) => {
        const c = section.columns[i];
        doc.text(text, x + pad, y + 3.5, {
          width: widths[i] - pad * 2, height: ROW, ellipsis: true, lineBreak: false,
          align: isRight(c.type) ? 'right' : 'left',
        });
        x += widths[i];
      });
      doc.x = left;
      doc.y = y + ROW;
    };

    drawRow(section.columns.map((c) => c.label), { header: true });
    if (section.rows.length === 0) {
      doc.font('regular').fontSize(8).fillColor('#64748b').text('No records.', left + pad, doc.y + 3);
      doc.y += 6;
    }
    section.rows.forEach((row, idx) => {
      drawRow(section.columns.map((c) => display(row[c.key], c.type)), { shade: idx % 2 === 1 });
    });
    if (section.totals) {
      drawRow(section.columns.map((c, i) => {
        if (c.key in section.totals) return display(section.totals[c.key], c.type);
        return i === 0 ? 'Total' : '';
      }), { bold: true });
    }
    doc.moveDown(1);
  }

  // Footer on every page
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i += 1) {
    doc.switchToPage(i);
    const saved = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    doc.font('regular').fontSize(7.5).fillColor('#64748b')
      .text(`${brand} · ${report.title}`, left, doc.page.height - 30, { width: usable / 2, lineBreak: false })
      .text(`Page ${i + 1} of ${range.count}`, left + usable / 2, doc.page.height - 30,
        { width: usable / 2, align: 'right', lineBreak: false });
    doc.page.margins.bottom = saved;
  }
  doc.end();
  return done;
}

// ------------------------------------------------------------------------------------ Excel

const MONEY_FMT = '"₱"#,##0.00;-"₱"#,##0.00';

function cellValue(value, type) {
  if (value === null || value === undefined || value === '') return null;
  switch (type) {
    case 'money':
    case 'int': return Number(value);
    case 'percent': return Number(value) / 100;
    case 'date': {
      const [y, m, d] = String(value).slice(0, 10).split('-').map(Number);
      return new Date(Date.UTC(y, m - 1, d));
    }
    default: return String(value);
  }
}

const NUM_FMT = { money: MONEY_FMT, int: '#,##0', percent: '0.0%', date: 'mmm d, yyyy' };

function sheetName(title, used) {
  let base = title.replace(/[[\]:*?/\\]/g, ' ').slice(0, 28).trim() || 'Sheet';
  let name = base;
  let n = 2;
  while (used.has(name.toLowerCase())) { name = `${base.slice(0, 26)} ${n}`; n += 1; }
  used.add(name.toLowerCase());
  return name;
}

async function toXlsx(report) {
  const wb = new ExcelJS.Workbook();
  wb.creator = brandOf(report);
  wb.created = new Date(report.generatedAt);
  const used = new Set();

  for (const section of report.sections) {
    const ws = wb.addWorksheet(sheetName(section.title, used));
    ws.addRow([`${brandOf(report)} - ${report.title}`]).font = { bold: true, size: 14 };
    ws.addRow([report.filterText || '']);
    ws.addRow([generatedText(report)]).font = { color: { argb: 'FF64748B' } };
    ws.addRow([section.title]).font = { bold: true, size: 12 };
    if (section.note) ws.addRow([section.note]).font = { italic: true, color: { argb: 'FF64748B' } };
    ws.addRow([]);

    const header = ws.addRow(section.columns.map((c) => c.label));
    header.font = { bold: true };
    header.eachCell((cell) => {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
      cell.border = { bottom: { style: 'thin' } };
    });
    ws.views = [{ state: 'frozen', ySplit: header.number }];

    const addValues = (values, bold) => {
      const row = ws.addRow(values);
      section.columns.forEach((c, i) => {
        const cell = row.getCell(i + 1);
        if (NUM_FMT[c.type]) cell.numFmt = NUM_FMT[c.type];
        if (isRight(c.type)) cell.alignment = { horizontal: 'right' };
      });
      if (bold) {
        row.font = { bold: true };
        row.eachCell((cell) => { cell.border = { top: { style: 'thin' } }; });
      }
    };
    section.rows.forEach((r) => addValues(section.columns.map((c) => cellValue(r[c.key], c.type)), false));
    if (section.totals) {
      addValues(section.columns.map((c, i) => {
        if (c.key in section.totals) return cellValue(section.totals[c.key], c.type);
        return i === 0 ? 'Total' : null;
      }), true);
    }

    section.columns.forEach((c, i) => {
      const longest = Math.max(
        c.label.length,
        ...section.rows.slice(0, 500).map((r) => display(r[c.key], c.type).length)
      );
      ws.getColumn(i + 1).width = Math.min(Math.max(longest + 2, 10), 45);
    });
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

module.exports = { toPdf, toXlsx, display };
