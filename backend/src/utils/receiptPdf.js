// Draws one payment receipt as an A5 PDF (half of an A4 sheet).
const path = require('path');
const PDFDocument = require('pdfkit');
const { formatPeso } = require('./money');
const L = require('./labels');
const { amountInWords } = require('./amountInWords');

const FONT_DIR = path.join(__dirname, '..', 'assets', 'fonts');
const BRAND = 'Amity Velora';
const PURPLE = '#391c70';
const GOLD = '#d9b978';
const INK = '#0f172a';
const MUTED = '#64748b';
const RED = '#b91c1c';

const manila = (value, withTime = false) =>
  new Date(value).toLocaleString('en-PH', {
    timeZone: 'Asia/Manila',
    year: 'numeric', month: 'short', day: 'numeric',
    ...(withTime ? { hour: 'numeric', minute: '2-digit' } : {}),
  });

const memberName = (r) => [r.first_name, r.middle_name, r.last_name].filter(Boolean).join(' ');

function purposeLines(r) {
  const p = r.payment;
  if (r.kind === 'contribution') {
    return [
      ['Payment for', `Contribution, ${L.monthLabel(`${p.year}-${String(p.month).padStart(2, '0')}`)} (${L.cutoffLabel(p.cutoff_number)} cutoff)`],
      ['Cutoff date', L.dateLabel(p.cutoff_date)],
    ];
  }
  if (r.kind === 'advance') {
    const n = p.cutoffs.length;
    return [['Payment for', `Advance contribution, ${n} cutoff${n === 1 ? '' : 's'}`]];
  }
  return [
    ['Payment for', `Loan repayment, ${p.loan_reference}`],
    ['Loan released', p.release_date ? L.dateLabel(p.release_date) : '-'],
  ];
}

const sumCents = (items) => items.reduce((total, c) => total + Math.round(Number(c.amount) * 100), 0);

// The cutoffs one advance payment covers, in two columns so a whole year (24) fits. Returns the new y.
function drawCutoffs(doc, cutoffs, { left, width, y: startY }) {
  let y = startY + 6;
  doc.font('bold').fontSize(8).fillColor(MUTED).text('CUTOFFS COVERED', left, y);
  y += 14;
  const rowH = cutoffs.length > 12 ? 10 : 13;
  const perColumn = Math.ceil(cutoffs.length / 2);
  const colW = (width - 18) / 2;
  cutoffs.forEach((c, i) => {
    const x = left + (i < perColumn ? 0 : colW + 18);
    const rowY = y + (i % perColumn) * rowH;
    const partial = Number(c.paid_to_date) < Number(c.expected_amount);
    const note = c.is_void ? 'VOID' : partial ? 'Partly paid' : '';
    doc.font('regular').fontSize(8).fillColor(INK).text(L.dateLabel(c.cutoff_date), x + 6, rowY);
    if (note) doc.font('regular').fontSize(7).fillColor(c.is_void ? RED : MUTED).text(note, x + 62, rowY + 0.8);
    doc.font('bold').fontSize(8).fillColor(c.is_void ? MUTED : INK)
      .text(formatPeso(c.amount), x + 100, rowY, { width: colW - 100, align: 'right', strike: c.is_void });
  });
  y += perColumn * rowH + 2;
  doc.moveTo(left, y).lineTo(left + width, y).lineWidth(0.7).stroke(GOLD);
  const total = sumCents(cutoffs);
  const voided = sumCents(cutoffs.filter((c) => c.is_void));
  const summary = voided
    ? `Total ${formatPeso(total / 100)}   Voided ${formatPeso(voided / 100)}   Still valid ${formatPeso((total - voided) / 100)}`
    : `Total ${formatPeso(total / 100)}`;
  doc.font('bold').fontSize(9).fillColor(INK).text(summary, left, y + 3, { width, align: 'right' });
  return y + 17;
}

function renderReceipt(r, { printedAt = new Date() } = {}) {
  const p = r.payment;
  const doc = new PDFDocument({
    size: 'A5',
    margins: { top: 34, bottom: 30, left: 34, right: 34 },
    info: { Title: `${BRAND} - Payment Receipt ${r.receipt_number}`, Author: BRAND },
  });
  doc.registerFont('regular', path.join(FONT_DIR, 'NotoSans-Regular.ttf'));
  doc.registerFont('bold', path.join(FONT_DIR, 'NotoSans-Bold.ttf'));

  const chunks = [];
  doc.on('data', (c) => chunks.push(c));
  const done = new Promise((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  const left = doc.page.margins.left;
  const width = doc.page.width - left - doc.page.margins.right;
  const top = doc.page.margins.top;

  // ---- header
  doc.font('bold').fontSize(17).fillColor(PURPLE).text(BRAND, left, top);
  doc.font('regular').fontSize(8).fillColor(MUTED).text('Cooperative contributions and loans', left, top + 22);
  doc.font('bold').fontSize(11).fillColor(INK)
    .text('PAYMENT RECEIPT', left, top, { width, align: 'right' });
  doc.font('bold').fontSize(10).fillColor(PURPLE)
    .text(r.receipt_number, left, top + 15, { width, align: 'right' });
  doc.font('regular').fontSize(8).fillColor(MUTED)
    .text(`Issued ${manila(r.issued_at, true)}`, left, top + 29, { width, align: 'right' });
  doc.moveTo(left, top + 46).lineTo(left + width, top + 46).lineWidth(1.5).stroke(GOLD);

  // ---- received from
  let y = top + 58;
  doc.font('regular').fontSize(8).fillColor(MUTED).text('RECEIVED FROM', left, y);
  doc.font('bold').fontSize(12).fillColor(INK).text(memberName(r), left, y + 11, { width });
  y = Math.max(y, doc.y - 28); // a long name may need a second line
  doc.font('regular').fontSize(9).fillColor(MUTED).text(`Member no. ${r.member_number}`, left, y + 28);

  // ---- amount box
  y += 48;
  const words = amountInWords(p.amount);
  const wordsH = doc.font('regular').fontSize(8).heightOfString(words, { width: width - 24 });
  const boxH = 50 + wordsH;
  doc.roundedRect(left, y, width, boxH, 6).fill('#f5f1fd');
  doc.font('regular').fontSize(8).fillColor(MUTED).text('AMOUNT RECEIVED', left + 12, y + 9);
  doc.font('bold').fontSize(20).fillColor(PURPLE).text(formatPeso(p.amount), left + 12, y + 19);
  doc.font('regular').fontSize(8).fillColor(INK).text(words, left + 12, y + 44, { width: width - 24 });

  // ---- details
  y += boxH + 14;
  const rows = [
    ...purposeLines(r),
    ['Payment date', L.dateLabel(p.payment_date)],
    ['Payment method', L.method(p.payment_method)],
    ['Reference no.', p.reference_number || '-'],
  ];
  if (r.kind === 'contribution' && !p.is_void) {
    rows.push(['Paid for this cutoff', `${formatPeso(p.paid_to_date)} of ${formatPeso(p.expected_amount)}`]);
  }
  if (r.kind === 'loan' && !p.is_void) {
    rows.push(['Balance after payment', formatPeso(Math.max(0, Number(p.balance_after)))]);
  }
  // A voided advance leaves its remarks out: the void notice needs the room.
  if (p.remarks && !(r.kind === 'advance' && p.is_void)) rows.push(['Remarks', p.remarks]);
  rows.push(['Recorded by', p.recorded_by_username]);

  const labelW = 128;
  // Long text prints at most 3 lines, so the receipt always fits one A5 page.
  // One line only when an advance lists more than 12 cutoffs below.
  const maxH = doc.font('bold').fontSize(9).heightOfString(p.cutoffs?.length > 12 ? 'A' : 'A\nA\nA');
  rows.forEach(([label, value], i) => {
    const h = Math.max(15, Math.min(maxH, doc.font('bold').fontSize(9).heightOfString(String(value), { width: width - labelW - 8 })) + 5);
    if (i % 2 === 0) doc.rect(left, y - 2, width, h).fill('#f8fafc');
    doc.font('regular').fontSize(9).fillColor(MUTED).text(label, left + 6, y + 1, { width: labelW });
    doc.font('bold').fontSize(9).fillColor(INK).text(String(value), left + labelW, y + 1, { width: width - labelW - 8, height: maxH, ellipsis: true });
    y += h;
  });
  if (r.kind === 'advance') y = drawCutoffs(doc, p.cutoffs, { left, width, y });

  // ---- void notice
  if (p.is_void) {
    y += 8;
    const maxReason = p.cutoffs?.length > 12 ? 40 : 150;
    const reason = p.void_reason.length > maxReason ? `${p.void_reason.slice(0, maxReason)}…` : p.void_reason;
    const note = `This payment was voided on ${manila(p.voided_at, true)}${p.voided_by_username ? ` by ${p.voided_by_username}` : ''}. Reason: ${reason}. It is not counted in any balance. The receipt number is not reused.`;
    const h = doc.font('regular').fontSize(8.5).heightOfString(note, { width: width - 20 }) + 22;
    doc.roundedRect(left, y, width, h, 5).lineWidth(1).stroke(RED);
    doc.font('bold').fontSize(9).fillColor(RED).text('VOIDED', left + 10, y + 6);
    doc.font('regular').fontSize(8.5).fillColor(INK).text(note, left + 10, y + 18, { width: width - 20 });
    y += h;

    // Large diagonal VOID mark across the page.
    doc.save();
    doc.rotate(-30, { origin: [doc.page.width / 2, doc.page.height / 2] });
    doc.font('bold').fontSize(110).fillColor(RED).fillOpacity(0.13)
      .text('VOID', 0, doc.page.height / 2 - 70, { width: doc.page.width, align: 'center', lineBreak: false });
    doc.restore();
    doc.fillOpacity(1);
  }

  // ---- signature and footer
  const bottom = doc.page.height - doc.page.margins.bottom;
  const sigY = Math.max(y + 30, bottom - 62);
  // Only a voided receipt with a long list can run out of room; it needs no signature.
  if (sigY <= bottom - 36) {
    doc.moveTo(left + width - 170, sigY).lineTo(left + width, sigY).lineWidth(0.7).stroke(MUTED);
    doc.font('regular').fontSize(8).fillColor(MUTED)
      .text('Received by (signature over printed name)', left + width - 170, sigY + 3, { width: 170, align: 'center' });
  }

  doc.font('regular').fontSize(7).fillColor(MUTED)
    .text('This is an acknowledgement of payment for cooperative records. It is not a BIR official receipt or invoice.',
      left, bottom - 22, { width, align: 'center' })
    .text(`Printed ${manila(printedAt, true)} (Philippine time)`, left, bottom - 12, { width, align: 'center', lineBreak: false });

  doc.end();
  return done;
}

module.exports = { renderReceipt, BRAND };
