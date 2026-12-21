// Unit tests for dashboard date helpers (no database):  npm run test:unit
const assert = require('assert/strict');
const { monthRange, nextCutoff } = require('../src/services/dashboardService');

let passed = 0;
const t = (name, fn) => { fn(); passed += 1; console.log(`  PASS  ${name}`); };

t('month range covers the whole Manila month, including leap February', () => {
  assert.deepEqual(monthRange('2026-12-31'), { monthStart: '2026-12-01', monthEnd: '2026-12-31' });
  assert.deepEqual(monthRange('2028-02-10'), { monthStart: '2028-02-01', monthEnd: '2028-02-29' });
  assert.deepEqual(monthRange('2026-02-01'), { monthStart: '2026-02-01', monthEnd: '2026-02-28' });
});
t('next cutoff: the 15th up to and including the 15th, then the last day of the month', () => {
  assert.deepEqual(nextCutoff('2026-11-01'), { date: '2026-11-15', cutoffNumber: 1 });
  assert.deepEqual(nextCutoff('2026-11-15'), { date: '2026-11-15', cutoffNumber: 1 });
  assert.deepEqual(nextCutoff('2026-11-16'), { date: '2026-11-30', cutoffNumber: 2 });
  assert.deepEqual(nextCutoff('2026-02-28'), { date: '2026-02-28', cutoffNumber: 2 });
  assert.deepEqual(nextCutoff('2028-02-29'), { date: '2028-02-29', cutoffNumber: 2 });
});
t('Phase 13: in December the next due date is 15 January (December is due earlier)', () => {
  assert.deepEqual(nextCutoff('2027-12-01'), { date: '2028-01-15', cutoffNumber: 1 });
  assert.deepEqual(nextCutoff('2027-12-31'), { date: '2028-01-15', cutoffNumber: 1 });
});
const { openDate, dueDate, cycleYearOf, cycleRange } = require('../src/utils/dates');
t('Phase 16: December cutoffs open and are due with the matching cutoffs of the chosen month', () => {
  const dates = (m) => [1, 2].flatMap((n) => [openDate(2028, 12, n, m), dueDate(2028, 12, n, m)]);
  assert.deepEqual(dates(1), ['2028-01-01', '2028-01-15', '2028-01-16', '2028-01-31']);
  assert.deepEqual(dates(2), ['2028-02-01', '2028-02-15', '2028-02-16', '2028-02-29']);
  assert.deepEqual(dates(6), ['2028-06-01', '2028-06-15', '2028-06-16', '2028-06-30']);
  assert.deepEqual(dates(11), ['2028-11-01', '2028-11-15', '2028-11-16', '2028-11-30']);
  assert.equal(dueDate(2028, 3, 1, 6), '2028-03-15'); // other months are not affected
  assert.equal(dueDate(2027, 11, 2), '2027-11-30');
  assert.equal(dueDate(2028, 2, 2), '2028-02-29');
  assert.equal(openDate(2027, 11, 2), '2027-11-16');
});
const { firstCycleFor } = require('../src/services/decemberService');
t('Phase 16: a new December month starts this cycle only when nobody is late from the start', () => {
  const at = (today, month, runningMonth = 11) => firstCycleFor(month, { today, year: 2027, runningMonth });
  assert.equal(at('2026-12-21', 1), 2027); // before the cycle starts: any month
  assert.equal(at('2027-01-15', 1), 2027); // still in time on the 15th
  assert.equal(at('2027-01-16', 1), 2028); // too late for January ...
  assert.equal(at('2027-01-16', 2), 2027); // ... but not for February
  assert.equal(at('2027-06-01', 9, 6), 2028); // December already opened with June
  assert.equal(at('2027-05-31', 9, 6), 2027);
  assert.equal(at('2027-11-01', 11, 11), 2028);
});
t('Phase 13: a cycle is 1 January to 15 December; 16-31 December is the next cycle', () => {
  assert.deepEqual(cycleRange(2027), { start: '2027-01-01', end: '2027-12-15' });
  assert.equal(cycleYearOf('2027-01-01'), 2027);
  assert.equal(cycleYearOf('2027-12-15'), 2027);
  assert.equal(cycleYearOf('2027-12-16'), 2028);
  assert.equal(cycleYearOf('2026-12-31'), 2027);
});
console.log(`\n${passed} passed`);
require('../src/config/db').pool.end();
