// Unit tests for the receipt layout (no database):  npm run test:unit
// Every piece of text drawn is recorded with its real height, so overlapping rows are caught.
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');
const { renderReceipt } = require('../src/utils/receiptPdf');

const drawn = [];
let pages = 0;
const originalText = PDFDocument.prototype.text;
PDFDocument.prototype.text = function text(value, x, y, options) {
  const result = originalText.call(this, value, x, y, options);
  if (typeof x === 'number') drawn.push({ value: String(value), x, top: y, bottom: this.y });
  return result;
};
const originalAddPage = PDFDocument.prototype.addPage;
PDFDocument.prototype.addPage = function addPage(...args) { pages += 1; return originalAddPage.apply(this, args); };

const receipt = (payment = {}, member = {}) => ({
  kind: 'contribution', receipt_number: 'AV-2027-000012', issued_at: '2027-01-05T02:00:00Z',
  first_name: 'Ana', middle_name: null, last_name: 'Santos', member_number: 'M-0001', ...member,
  payment: {
    amount: '1000.00', year: 2027, month: 10, cutoff_number: 2, cutoff_date: '2027-10-31', payment_date: '2027-01-05',
    payment_method: 'gcash', reference_number: 'G-1', paid_to_date: '1000.00', expected_amount: '1000.00',
    remarks: null, recorded_by_username: 'admin1', is_void: false, ...payment,
  },
});

const advance = (n, { payment = {}, member = {}, cutoff = () => ({}) } = {}) => ({
  ...receipt({ amount: String(n * 1000), ...payment }, member),
  kind: 'advance',
  payment: {
    ...receipt({ amount: String(n * 1000), ...payment }).payment,
    cutoffs: Array.from({ length: n }, (_, i) => ({
      cutoff_date: `2027-${String(Math.floor(i / 2) + 1).padStart(2, '0')}-${i % 2 ? '28' : '15'}`,
      amount: '1000.00', expected_amount: '1000.00', paid_to_date: '1000.00', is_void: false, ...cutoff(i),
    })),
  },
});
const LONG = 'Paid by the member through a relative at the office. '.repeat(9).trim();
const LONG_NAME = { first_name: 'Maria Concepcion Esperanza', middle_name: 'Villanueva-Buenaventura', last_name: 'Dela Cruz-Macapagal' };
const cases = [
  ['a cutoff name that needs two lines (October, end of month)', receipt()],
  ['a long member name', receipt({}, LONG_NAME)],
  ['long remarks, reference and void reason', receipt({
    remarks: LONG, reference_number: 'R'.repeat(100), is_void: true, voided_at: '2027-02-01T02:00:00Z', voided_by_username: 'admin1', void_reason: LONG,
  })],
  ['an advance for 6 cutoffs', advance(6)],
  ['an advance for a whole year (24 cutoffs), long texts, some voided', advance(24, {
    payment: { amount: '240000', remarks: LONG, reference_number: 'R'.repeat(100) }, member: LONG_NAME,
    cutoff: (i) => ({ amount: '10000.00', expected_amount: '10000.00', paid_to_date: i === 23 ? '500.00' : '10000.00', is_void: i === 3 }),
  })],
  ['an advance for a whole year, all voided', advance(24, {
    payment: { remarks: LONG, reference_number: 'R'.repeat(100), is_void: true, voided_at: '2027-02-01T02:00:00Z', voided_by_username: 'admin1', void_reason: LONG },
    member: LONG_NAME, cutoff: () => ({ is_void: true }),
  })],
  ['an advance for 12 cutoffs with long texts', advance(12, { payment: { remarks: LONG, reference_number: 'R'.repeat(100) }, member: LONG_NAME })],
];

(async () => {
  let passed = 0;
  for (const [name, r] of cases) {
    drawn.length = 0;
    pages = 0;
    const pdf = await renderReceipt(r);
    if (process.env.SAMPLE_DIR) fs.writeFileSync(path.join(process.env.SAMPLE_DIR, `layout-${passed + 1}.pdf`), pdf); // for a visual check
    assert.equal(pages, 1, `${name}: must fit one page`);
    // Same column: a text must end before the next one starts (the big VOID mark is meant to overlap).
    const columns = Map.groupBy(drawn.filter((d) => !(d.value === 'VOID' && d.x === 0)), (d) => Math.round(d.x));
    for (const items of columns.values()) {
      items.sort((a, b) => a.top - b.top);
      for (let i = 1; i < items.length; i += 1) {
        // The header prints left and right parts from the same x, so rows start below it.
        if (items[i - 1].top < 90) continue;
        // The large amount has empty space below its digits, inside its own line height.
        if (items[i].value.endsWith('/100')) continue;
        assert.ok(items[i - 1].bottom <= items[i].top + 1.5, `${name}: "${items[i - 1].value.slice(0, 40)}" runs into "${items[i].value.slice(0, 40)}"`);
      }
    }
    passed += 1;
    console.log(`  PASS  ${name}`);
  }
  console.log(`\n${passed} passed, 0 failed`);
})().catch((err) => { console.error(`  FAIL  ${err.message}`); process.exit(1); });
