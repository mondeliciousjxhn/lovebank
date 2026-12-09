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
t('Phase 13: in December the next due date is 15 January (December is due on 30 November)', () => {
  assert.deepEqual(nextCutoff('2027-12-01'), { date: '2028-01-15', cutoffNumber: 1 });
  assert.deepEqual(nextCutoff('2027-12-31'), { date: '2028-01-15', cutoffNumber: 1 });
});
const { openDate, dueDate, cycleYearOf, cycleRange } = require('../src/utils/dates');
t('Phase 13: December cutoffs open on 16 November and are due on 30 November', () => {
  assert.equal(openDate(2027, 12, 1), '2027-11-16');
  assert.equal(openDate(2027, 12, 2), '2027-11-16');
  assert.equal(dueDate(2027, 12, 1), '2027-11-30');
  assert.equal(dueDate(2027, 12, 2), '2027-11-30');
  assert.equal(dueDate(2027, 11, 2), '2027-11-30');
  assert.equal(dueDate(2028, 2, 2), '2028-02-29');
  assert.equal(openDate(2027, 11, 2), '2027-11-16');
});
t('Phase 13: a cycle is 1 January to 15 December; 16-31 December is the next cycle', () => {
  assert.deepEqual(cycleRange(2027), { start: '2027-01-01', end: '2027-12-15' });
  assert.equal(cycleYearOf('2027-01-01'), 2027);
  assert.equal(cycleYearOf('2027-12-15'), 2027);
  assert.equal(cycleYearOf('2027-12-16'), 2028);
  assert.equal(cycleYearOf('2026-12-31'), 2027);
});
console.log(`\n${passed} passed`);
