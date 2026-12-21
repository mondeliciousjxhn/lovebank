// Phase 16 API tests: the month in which December's cutoffs are paid.
//   npm run test:api            (in the backend folder)
//
// NEXT (the cycle after the current one) is used as the first cycle, so all of it is in the
// future. PAST is a finished year, for due dates that have already gone by.
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const h = require('./helpers/testServer');
const { cycleYearOf } = require('../src/utils/dates');

const PASS = 'Passw0rd!x';
const run = h.createRunner();
let db;
const all = async (sql, params = []) => (await db.query(sql, params)).rows;
const one = async (sql, params) => (await all(sql, params))[0];
const set = (key, value) => db.query('UPDATE system_settings SET setting_value = $1 WHERE setting_key = $2', [String(value), key]);

async function main() {
  console.log(`Preparing test database "${h.TEST_DB}" ...`);
  await h.resetDatabase();
  h.seedUser('admin1', 'TempPass123', 'admin');
  h.seedUser('mod1', 'TempPass123', 'moderator');
  await h.startServer();
  db = h.testPool();
  const admin = h.api(await h.loginAndActivate('admin1', 'TempPass123', PASS));
  const mod = h.api(await h.loginAndActivate('mod1', 'TempPass123', PASS));
  const { today } = await one("SELECT (NOW() AT TIME ZONE 'Asia/Manila')::date::text AS today");
  const NEXT = cycleYearOf(today) + 1;
  const PAST = Number(today.slice(0, 4)) - 1;
  await set('cycle_start_year', NEXT);
  const created = await admin.post('/members', { first_name: 'Dina', last_name: 'December', number_of_heads: 1, username: 'decA', password: 'TempPass123' });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const A = created.body.member;
  const member = h.api(await h.loginAndActivate('decA', 'TempPass123', PASS));
  const change = (month) => admin.put('/settings/december-month', { month });
  const december = (year) => all(
    'SELECT cutoff_date, opens_on, due_date FROM contribution_periods WHERE year = $1 AND month = 12 ORDER BY cutoff_number', [year]);

  run.section('The setting');
  await run.check('it starts at November, and nothing changes until an Admin changes it', async () => {
    const d = (await admin.get('/settings/contribution')).body.december;
    assert.equal(d.month, 11);
    assert.equal(d.nextMonth, 11);
    assert.equal(d.cycleYear, NEXT);
    assert.deepEqual(d.options.map((o) => o.month), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    assert.ok(d.options.every((o) => o.fromCycle === NEXT));
  });
  await run.check('only an Admin can change it; everyone else is refused by the backend', async () => {
    assert.equal((await mod.get('/settings/contribution')).body.canEditDecember, false);
    assert.equal((await mod.put('/settings/december-month', { month: 1 })).status, 403);
    assert.equal((await member.put('/settings/december-month', { month: 1 })).status, 403);
    assert.equal((await h.api().put('/settings/december-month', { month: 1 })).status, 401);
  });
  await run.check('only January to November; the same month again is refused', async () => {
    for (const bad of [0, 12, 13, 'June', '', null, 1.5]) assert.equal((await change(bad)).status, 422, String(bad));
    const same = await change(11);
    assert.equal(same.status, 400);
    assert.equal(same.body.code, 'NO_CHANGE');
  });

  run.section('What follows the setting');
  await run.check('changing it is saved, with history and an audit log entry', async () => {
    const r = await change(1);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.december.month, 1);
    const last = r.body.history[0];
    assert.deepEqual([last.setting_key, last.old_value, last.new_value, last.changed_by_username], ['december_month', '11', '1', 'admin1']);
    const log = await one("SELECT old_values, new_values FROM audit_logs WHERE action = 'change_december_month' ORDER BY id DESC LIMIT 1");
    assert.equal(Number(log.old_values.december_month), 11);
    assert.deepEqual([log.new_values.december_month, log.new_values.from_cycle], [1, NEXT]);
    assert.equal((await (await fetch(`${h.BASE}/about`)).json()).december_month, 1);
  });
  await run.check('an advance pays each January cutoff together with its December cutoff first', async () => {
    const r = await mod.post(`/members/${A.id}/advance`, { amount: '2500', payment_date: today, payment_method: 'cash' });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.deepEqual(r.body.allocations.map((a) => [a.cutoff_date, a.due_date, a.amount]), [
      [`${NEXT}-01-15`, `${NEXT}-01-15`, '500.00'],
      [`${NEXT}-12-15`, `${NEXT}-01-15`, '500.00'],
      [`${NEXT}-01-31`, `${NEXT}-01-31`, '500.00'],
      [`${NEXT}-12-31`, `${NEXT}-01-31`, '500.00'],
      [`${NEXT}-02-15`, `${NEXT}-02-15`, '500.00'],
    ]);
    assert.equal(r.body.summary.paid_up_to, `${NEXT}-02-15`);
    assert.equal(r.body.summary.cutoffs, 24);
  });
  await run.check('changing the month again moves unopened December dates; what was paid stays paid', async () => {
    assert.equal((await change(6)).status, 200);
    assert.deepEqual(await december(NEXT), [
      { cutoff_date: `${NEXT}-12-15`, opens_on: `${NEXT}-06-01`, due_date: `${NEXT}-06-15` },
      { cutoff_date: `${NEXT}-12-31`, opens_on: `${NEXT}-06-16`, due_date: `${NEXT}-06-30` },
    ]);
    const { n } = await one(
      `SELECT COUNT(*)::int n FROM contributions c JOIN contribution_periods p ON p.id = c.contribution_period_id
        WHERE c.member_id = $1 AND p.month = 12 AND c.status = 'paid'`, [A.id]);
    assert.equal(n, 2);
  });
  await run.check('the rest of the cycle can still be paid ahead, and then it is paid up to 31 December', async () => {
    const r = await mod.post(`/members/${A.id}/advance`, { amount: '9500', payment_date: today, payment_method: 'cash' });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.summary.max_advance, '0.00');
    assert.equal(r.body.summary.paid_up_to, `${NEXT}-12-31`);
  });

  run.section('Past due dates and the next cycle');
  await run.check('a finished year: December opened and fell due in the chosen month, and late follows it', async () => {
    await set('cycle_start_year', PAST);
    await set('december_month', 3);
    await set('december_month_from', PAST);
    await db.query('UPDATE members SET contribution_start_date = $1 WHERE id = $2', [`${PAST}-01-01`, A.id]);
    assert.equal((await admin.post('/contributions/generate')).status, 200);
    assert.deepEqual((await december(PAST)).map((p) => [p.opens_on, p.due_date]), [
      [`${PAST}-03-01`, `${PAST}-03-15`], [`${PAST}-03-16`, `${PAST}-03-31`],
    ]);
    const c = await one(
      `SELECT c.id, c.status FROM contributions c JOIN contribution_periods p ON p.id = c.contribution_period_id
        WHERE c.member_id = $1 AND p.year = $2 AND p.month = 12 AND p.cutoff_number = 1`, [A.id, PAST]);
    assert.equal(c.status, 'no_contribution');
    const pay = (date, amount) => mod.post(`/contributions/${c.id}/payments`, { amount, payment_date: date, payment_method: 'cash' });
    assert.equal((await pay(`${PAST}-03-15`, '200')).status, 201);
    assert.equal((await pay(`${PAST}-03-16`, '300')).status, 201);
    const late = (await mod.get(`/contributions/payments?member_id=${A.id}&limit=100`)).body.payments
      .filter((p) => p.payment_date.startsWith(String(PAST)));
    assert.deepEqual(late.map((p) => [p.payment_date, p.is_late]).sort(), [[`${PAST}-03-15`, false], [`${PAST}-03-16`, true]]);
  });
  await run.check('once December has opened, a change waits for the next cycle and moves no past dates', async () => {
    const before = await december(PAST);
    await set('december_month', 1);
    const running = (await admin.get('/settings/contribution')).body.december;
    const expected = running.options.find((o) => o.month === 8).fromCycle;
    const r = await change(8);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.december.nextMonth, 8);
    assert.equal(r.body.december.month, expected === running.cycleYear ? 8 : 1);
    assert.equal(Number((await one("SELECT setting_value v FROM system_settings WHERE setting_key = 'december_month_from'")).v), expected);
    assert.deepEqual(await december(PAST), before);
  });
  await run.check('going back to the running month cancels a waiting change', async () => {
    const running = cycleYearOf(today);
    await set('december_month', 8);
    await set('december_month_from', running + 1);
    await set('december_month_before', 1);
    const waiting = (await admin.get('/settings/contribution')).body.december;
    assert.deepEqual([waiting.month, waiting.nextMonth], [1, 8]);
    const r = await change(1);
    assert.deepEqual([r.body.december.month, r.body.december.nextMonth], [1, 1]);
  });
  await run.check('the member dashboard counts two cutoffs per due date in the chosen month', async () => {
    const d = (await member.get('/dashboard/member')).body.nextCutoff;
    await set('december_month', Number(d.date.slice(5, 7)) === 12 ? 11 : Number(d.date.slice(5, 7)));
    await set('december_month_from', 2000);
    await db.query('DELETE FROM contributions c USING contribution_periods p WHERE p.id = c.contribution_period_id AND p.year >= $1 AND c.actual_amount = 0', [Number(d.date.slice(0, 4))]);
    await db.query('DELETE FROM contribution_periods p WHERE p.month = 12 AND p.year = $1 AND NOT EXISTS (SELECT 1 FROM contributions c WHERE c.contribution_period_id = p.id)', [Number(d.date.slice(0, 4))]);
    const after = (await member.get('/dashboard/member')).body.nextCutoff;
    assert.equal(after.date, d.date);
    assert.equal(after.cutoffs_due, 2);
    assert.equal(after.expected, '1000.00');
  });
  await run.check('migration 014 moves only unopened December cutoffs to the new November dates', async () => {
    const y = 2090;
    await db.query(
      `INSERT INTO contribution_periods (year, month, cutoff_number, cutoff_date, due_date, opens_on)
       VALUES ($1, 12, 1, make_date($1, 12, 15), make_date($1, 11, 30), make_date($1, 11, 16)),
              ($1, 12, 2, make_date($1, 12, 31), make_date($1, 11, 30), make_date($1, 11, 16))`, [y]);
    const before = await december(PAST);
    const sql = fs.readFileSync(path.join(__dirname, '../src/migrations/014_december_month.sql'), 'utf8');
    await db.query(sql.slice(sql.indexOf('UPDATE contribution_periods')));
    assert.deepEqual((await december(y)).map((p) => [p.opens_on, p.due_date]), [
      [`${y}-11-01`, `${y}-11-15`], [`${y}-11-16`, `${y}-11-30`],
    ]);
    assert.deepEqual(await december(PAST), before);
  });

  if (process.env.SHOW_SERVER) console.log(h.serverLog());
  h.stopServer();
  await db.end();
  process.exitCode = run.summary() ? 1 : 0;
}

main().catch((err) => {
  console.error(err);
  h.stopServer();
  process.exit(1);
});
