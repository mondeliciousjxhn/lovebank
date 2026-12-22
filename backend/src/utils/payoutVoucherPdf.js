// Draws one year-end Payout Voucher as an A5 PDF (same look as the payment receipt).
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

function renderPayoutVoucher(v, { printedAt = new Date() } = {}) {
  const doc = new PDFDocument({
    size: 'A5',
    margins: { top: 34, bottom: 30, left: 34, right: 34 },
    info: { Title: `${BRAND} - Payout Voucher ${v.voucher_number}`, Author: BRAND },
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
  doc.font('bold').fontSize(11).fillColor(INK).text('PAYOUT VOUCHER', left, top, { width, align: 'right' });
  doc.font('bold').fontSize(10).fillColor(PURPLE).text(v.voucher_number, left, top + 15, { width, align: 'right' });
  doc.font('regular').fontSize(8).fillColor(MUTED)
    .text(`Issued ${manila(v.created_at, true)}`, left, top + 29, { width, align: 'right' });
  doc.moveTo(left, top + 46).lineTo(left + width, top + 46).lineWidth(1.5).stroke(GOLD);

  // ---- paid to
  let y = top + 58;
  doc.font('regular').fontSize(8).fillColor(MUTED).text('PAID TO', left, y);
  doc.font('bold').fontSize(12).fillColor(INK).text(v.member_name, left, y + 11, { width });
  y = Math.max(y, doc.y - 28); // a long name may need a second line
  doc.font('regular').fontSize(9).fillColor(MUTED)
    .text(`Member no. ${v.member_number} · Year-end payout, ${v.cycle_year} cycle`, left, y + 28, { width });

  // ---- amount box
  y += 48;
  const words = amountInWords(v.net_payout);
  const wordsH = doc.font('regular').fontSize(8).heightOfString(words, { width: width - 24 });
  const boxH = 50 + wordsH;
  doc.roundedRect(left, y, width, boxH, 6).fill('#f5f1fd');
  doc.font('regular').fontSize(8).fillColor(MUTED).text('AMOUNT PAID OUT', left + 12, y + 9);
  doc.font('bold').fontSize(20).fillColor(PURPLE).text(formatPeso(v.net_payout), left + 12, y + 19);
  doc.font('regular').fontSize(8).fillColor(INK).text(words, left + 12, y + 44, { width: width - 24 });

  // ---- how it was worked out
  y += boxH + 14;
  const rows = [
    ['Contributed in the cycle', formatPeso(v.contributed)],
    [`Dividend (${v.heads} head${v.heads === 1 ? '' : 's'})`, formatPeso(v.interest_share)],
    ['Total due to member', formatPeso(v.gross)],
    ['Less: loan balance settled', v.loan_deduction === '0.00' ? formatPeso(0) : `- ${formatPeso(v.loan_deduction)}`],
  ];
  (v.deductions || []).forEach((d) => {
    rows.push([`   ${d.loan_reference}`, `${formatPeso(d.amount)}${d.receipt_number ? ` (receipt ${d.receipt_number})` : ''}`]);
  });
  rows.push(['Net payout', formatPeso(v.net_payout)]);
  if (Number(v.loan_left) > 0) rows.push(['Loan balance still open', formatPeso(v.loan_left)]);
  rows.push(['Dividend per head (cycle)', formatPeso(v.dividend_per_head)]);

  const labelW = 170;
  rows.forEach(([label, value], i) => {
    const h = Math.max(15, doc.font('bold').fontSize(9).heightOfString(String(value), { width: width - labelW - 8 }) + 5);
    if (i % 2 === 0) doc.rect(left, y - 2, width, h).fill('#f8fafc');
    doc.font('regular').fontSize(9).fillColor(MUTED).text(label, left + 6, y + 1, { width: labelW });
    doc.font('bold').fontSize(9).fillColor(INK).text(String(value), left + labelW, y + 1, { width: width - labelW - 8 });
    y += h;
  });

  // ---- void notice
  if (v.is_void) {
    y += 8;
    const note = `This voucher was voided on ${manila(v.voided_at, true)}${v.voided_by_username ? ` by ${v.voided_by_username}` : ''}. Reason: ${v.void_reason}. The payout went back to the cash ledger; the loan settlement stays. The voucher number is not reused.`;
    const h = doc.font('regular').fontSize(8.5).heightOfString(note, { width: width - 20 }) + 22;
    doc.roundedRect(left, y, width, h, 5).lineWidth(1).stroke(RED);
    doc.font('bold').fontSize(9).fillColor(RED).text('VOIDED', left + 10, y + 6);
    doc.font('regular').fontSize(8.5).fillColor(INK).text(note, left + 10, y + 18, { width: width - 20 });
    y += h;
    doc.save();
    doc.rotate(-30, { origin: [doc.page.width / 2, doc.page.height / 2] });
    doc.font('bold').fontSize(110).fillColor(RED).fillOpacity(0.13)
      .text('VOID', 0, doc.page.height / 2 - 70, { width: doc.page.width, align: 'center', lineBreak: false });
    doc.restore();
    doc.fillOpacity(1);
  }

  // ---- signatures and footer
  const bottom = doc.page.height - doc.page.margins.bottom;
  const sigY = Math.max(y + 34, bottom - 62);
  const sigW = (width - 30) / 2;
  doc.moveTo(left, sigY).lineTo(left + sigW, sigY).lineWidth(0.7).stroke(MUTED);
  doc.moveTo(left + width - sigW, sigY).lineTo(left + width, sigY).lineWidth(0.7).stroke(MUTED);
  doc.font('regular').fontSize(8).fillColor(MUTED)
    .text(`Released by (${v.created_by_username || 'staff'})`, left, sigY + 3, { width: sigW, align: 'center' })
    .text('Received by member (signature over printed name)', left + width - sigW, sigY + 3, { width: sigW, align: 'center' });

  doc.font('regular').fontSize(7).fillColor(MUTED)
    .text(`Cycle ${L.dateLabel(`${v.cycle_year}-01-01`)} to ${L.dateLabel(`${v.cycle_year}-12-15`)}. For cooperative records only.`,
      left, bottom - 22, { width, align: 'center' })
    .text(`Printed ${manila(printedAt, true)} (Philippine time)`, left, bottom - 12, { width, align: 'center', lineBreak: false });

  doc.end();
  return done;
}

module.exports = { renderPayoutVoucher };
