// Unit tests for the loan maths (no database needed):  npm run test:unit
const assert = require('assert/strict');
const m = require('../src/utils/loanMath');

let passed = 0;
const t = (name, fn) => { fn(); passed += 1; console.log(`  PASS  ${name}`); };

t('addMonths clamps to the end of short months', () => {
  assert.equal(m.addMonths('2026-01-31', 1), '2026-02-28');
  assert.equal(m.addMonths('2028-01-31', 1), '2028-02-29');
  assert.equal(m.addMonths('2026-01-31', 2), '2026-03-31');
  assert.equal(m.addMonths('2026-11-15', 3), '2027-02-15');
  assert.equal(m.addMonths('2026-12-31', 12), '2027-12-31');
});
t('interest = principal x rate x months, rounded half-up in centavos', () => {
  assert.equal(m.interestCents(1000000, '3', 6, 'flat'), 180000);
  assert.equal(m.interestCents(123456, '3', 1, 'flat'), 3704);
  assert.equal(m.interestCents(1010, '0.05', 1, 'flat'), 1);
  assert.equal(m.interestCents(1000000, '2.125', 12, 'flat'), 255000);
  assert.equal(m.interestCents(1000000, '3', 6, 'none'), 0);
  assert.equal(m.interestCents(1000000, '0', 6, 'flat'), 0);
  assert.equal(m.interestCents(1000000000, '100', 60, 'flat'), 60000000000); // biggest case, exact
});
t('rate validation', () => {
  ['0', '3', '2.5', '1.125', '100'].forEach((r) => assert.ok(m.isValidRate(r), r));
  ['-1', '100.001', '1.1234', 'abc', '', '1e2'].forEach((r) => assert.ok(!m.isValidRate(r), r));
});
t('split evenly: remainder on the last piece, sum unchanged', () => {
  assert.deepEqual(m.splitEvenly(1000, 3), [333, 333, 334]);
  assert.deepEqual(m.splitEvenly(5, 5), [1, 1, 1, 1, 1]);
});
t('allocate oldest first; charges go on the last instalment; overdue only when past due', () => {
  const inst = [1, 2, 3].map((n) => ({ installmentNumber: n, dueDate: `2026-0${n}-10`, amountCents: 1000 }));
  const a = m.allocate(inst, { creditCents: 1500, chargeCents: 200, today: '2026-02-20' });
  assert.deepEqual(a.map((x) => x.status), ['paid', 'overdue', 'pending']);
  assert.equal(a[1].paidCents, 500);
  assert.equal(a[2].dueCents, 1200);
  const b = m.allocate(inst, { creditCents: 3200, chargeCents: 200, today: '2026-09-01' });
  assert.ok(b.every((x) => x.status === 'paid'));
});
t('loan status', () => {
  const allocated = [{ status: 'overdue' }];
  assert.equal(m.deriveLoanStatus({ balanceCents: 0, creditCents: 5, allocated }), 'fully_paid');
  assert.equal(m.deriveLoanStatus({ balanceCents: 5, creditCents: 5, allocated }), 'overdue');
  assert.equal(m.deriveLoanStatus({ balanceCents: 5, creditCents: 5, allocated: [{ status: 'partial' }] }), 'partially_paid');
  assert.equal(m.deriveLoanStatus({ balanceCents: 5, creditCents: 0, allocated: [{ status: 'pending' }] }), 'released');
});
t('quote: instalments add up to the total for many cases', () => {
  for (const p of [100, 99999, 123457, 1000000000]) {
    for (const term of [1, 5, 7, 12, 60]) {
      if (p < term * 100) continue;
      const q = m.buildQuote({ principalCents: p, rate: '3', termMonths: term, method: 'flat', startDate: '2026-01-31' });
      assert.equal(q.installments.reduce((s, i) => s + i.amountCents, 0), q.totalCents);
      assert.ok(q.installments.every((i) => i.amountCents > 0));
    }
  }
});
console.log(`\n${passed} passed`);
