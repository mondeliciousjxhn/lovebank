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
  assert.deepEqual(nextCutoff('2026-12-01'), { date: '2026-12-15', cutoffNumber: 1 });
  assert.deepEqual(nextCutoff('2026-12-15'), { date: '2026-12-15', cutoffNumber: 1 });
  assert.deepEqual(nextCutoff('2026-12-16'), { date: '2026-12-31', cutoffNumber: 2 });
  assert.deepEqual(nextCutoff('2026-02-28'), { date: '2026-02-28', cutoffNumber: 2 });
  assert.deepEqual(nextCutoff('2028-02-29'), { date: '2028-02-29', cutoffNumber: 2 });
});
console.log(`\n${passed} passed`);
