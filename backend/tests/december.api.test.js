// Phase 18 API tests: each member pays December early in the month they choose.
//   npm run test:api            (in the backend folder)
//
// NEXT (the cycle after the current one) is used as the first cycle, so all of it is in the
// future. For other dates the service is called directly with a chosen "today".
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
  await db.query("UPDATE system_settings SET setting_value = $1 WHERE setting_key = 'cycle_start_year'", [String(NEXT)]);

  const newMember = async (first, heads) => {
    const r = await admin.post('/members', { first_name: first, last_name: 'December', number_of_heads: heads, username: `dec${first}`, password: 'TempPass123' });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    return r.body.member;
  };
  const [ana, ben, cora] = [await newMember('Ana', 2), await newMember('Ben', 1), await newMember('Cora', 1)];
  const pay = (m, amount, extra = { pay_for: 'december' }) => mod.post(`/members/${m.id}/advance`, {
    amount, payment_date: today, payment_method: 'cash', ...extra,
  });
  const december = async (m) => (await mod.get(`/members/${m.id}/advance`)).body.december;

  // The same service as the server uses, with a chosen "today".
  Object.assign(process.env, { DB_NAME: h.TEST_DB, DATABASE_URL: '' });
  const dbTime = require('../src/utils/dbTime');
  let fakeToday = today;
  dbTime.getToday = async () => fakeToday;
  const { recordAdvance } = require('../src/services/advanceService');
  const actor = { id: (await one("SELECT id FROM users WHERE username = 'mod1'")).id };
  const payOn = (day, m, amount, payFor) => {
    fakeToday = `${NEXT}-${day}`;
    return recordAdvance(m.id, { amount, payment_date: fakeToday, payment_method: 'cash', pay_for: payFor }, actor, null);
  };

  run.section('Paying December early');
  await run.check('December is 2 cutoffs x Heads x head value; only staff can record it', async () => {
    assert.deepEqual(await december(ana), { total: '2000.00', paid: '0.00', max_advance: '2000.00' });
    const member = h.api(await h.loginAndActivate('decAna', 'TempPass123', PASS));
    assert.equal((await member.post(`/members/${ana.id}/advance`, { amount: '1', payment_date: today, payment_method: 'cash', pay_for: 'december' })).status, 403);
  });
  await run.check('more than December, or an unknown choice, is refused and nothing is saved', async () => {
    const r = await pay(ana, '2000.01');
    assert.equal(r.status, 400);
    assert.equal(r.body.code, 'ADVANCE_LIMIT');
    for (const bad of ['january', '', 12, null]) assert.equal((await pay(ana, '100', { pay_for: bad })).status, 422, String(bad));
    assert.equal((await one('SELECT COUNT(*)::int n FROM contribution_advances')).n, 0);
  });
  await run.check('it pays only the two December cutoffs, with receipts, cash rows and an audit entry', async () => {
    const r = await pay(ana, '2000');
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.deepEqual(r.body.allocations.map((a) => [a.cutoff_date, a.due_date, a.amount, a.status]), [
      [`${NEXT}-12-15`, `${NEXT}-11-30`, '1000.00', 'paid'],
      [`${NEXT}-12-31`, `${NEXT}-11-30`, '1000.00', 'paid'],
    ]);
    assert.ok(r.body.allocations.every((a) => a.receipt_number));
    assert.deepEqual(r.body.summary.december, { total: '2000.00', paid: '2000.00', max_advance: '0.00' });
    assert.equal(r.body.summary.paid_up_to, null); // January is still unpaid
    assert.equal((await admin.get('/cash/summary')).body.balance, '2000.00');
    assert.equal((await mod.get('/reports/financial-summary')).body.meta.reconciliation, 'OK');
    const log = await one("SELECT new_values FROM audit_logs WHERE action = 'record_advance_payment' ORDER BY id DESC LIMIT 1");
    assert.equal(log.new_values.pay_for, 'december');
  });
  await run.check('December cannot be paid twice, and no other member gets it early', async () => {
    const r = await pay(ana, '1');
    assert.equal(r.status, 409);
    assert.match(r.body.message, /already paid/);
    assert.equal((await admin.post('/contributions/generate')).status, 200);
    assert.equal((await one('SELECT COUNT(*)::int n FROM contributions WHERE member_id = $1', [ben.id])).n, 0);
  });
  await run.check('"next cutoffs" starts at January and skips the paid December', async () => {
    const first = await pay(ana, '1000', {});
    assert.deepEqual(first.body.allocations.map((a) => a.cutoff_date), [`${NEXT}-01-15`]);
    assert.equal(first.body.summary.max_advance, '21000.00');
    const rest = await pay(ana, '21000', { pay_for: 'next' });
    assert.equal(rest.body.allocations.length, 21);
    assert.equal(rest.body.allocations.at(-1).cutoff_date, `${NEXT}-11-30`);
    assert.equal(rest.body.summary.paid_up_to, `${NEXT}-12-31`);
    assert.equal((await pay(ana, '1', {})).body.code, 'ADVANCE_FULL');
  });

  run.section('Each member in their own month');
  await run.check('Ben pays part in January and the rest in June', async () => {
    const jan = await payOn('01-20', ben, '700', 'december');
    assert.deepEqual(jan.allocations.map((a) => [a.amount, a.status]), [['500.00', 'paid'], ['200.00', 'partial']]);
    const june = await payOn('06-10', ben, '300', 'december');
    assert.deepEqual(june.allocations.map((a) => [a.cutoff_date, a.amount, a.status]), [[`${NEXT}-12-31`, '300.00', 'paid']]);
  });
  await run.check('Cora can still pay on 30 November, but not as an early payment on 1 December', async () => {
    const last = await payOn('11-30', cora, '500', 'december');
    assert.equal(last.allocations[0].cutoff_date, `${NEXT}-12-15`);
    await assert.rejects(payOn('12-01', cora, '500', 'december'), (e) => e.code === 'ADVANCE_FULL' && /due on 30 November/.test(e.message));
    fakeToday = today;
  });
  await run.check('voiding a December payment lets the member pay it again', async () => {
    const p = await one(
      `SELECT cp.id FROM contribution_payments cp JOIN contributions c ON c.id = cp.contribution_id JOIN contribution_periods p ON p.id = c.contribution_period_id
        WHERE c.member_id = $1 AND p.month = 12 ORDER BY cp.id LIMIT 1`, [ana.id]);
    assert.equal((await mod.post(`/contributions/payments/${p.id}/void`, { reason: 'Wrong member' })).status, 200);
    assert.deepEqual(await december(ana), { total: '2000.00', paid: '1000.00', max_advance: '1000.00' });
    assert.equal((await pay(ana, '1000')).status, 201);
  });

  run.section('The month setting is gone');
  await run.check('its address, its setting and the About value no longer exist', async () => {
    assert.equal((await admin.put('/settings/december-month', { month: 1 })).status, 404);
    assert.equal((await one("SELECT COUNT(*)::int n FROM system_settings WHERE setting_key LIKE 'december%'")).n, 0);
    assert.deepEqual(Object.keys(await (await fetch(`${h.BASE}/about`)).json()), ['head_value']);
  });
  await run.check('migration 015 puts December back on 30 November; paid stays paid, missed becomes pending', async () => {
    // As if January had been chosen and had passed: Cora's 2nd December cutoff was already "missed".
    await db.query(`INSERT INTO contribution_periods (year, month, cutoff_number, cutoff_date, due_date, opens_on)
      VALUES (2020, 12, 1, '2020-12-15', '2020-01-15', '2020-01-01')`);
    await db.query("UPDATE contribution_periods SET opens_on = make_date($1, 1, 1), due_date = make_date($1, 1, 15) WHERE year = $1 AND month = 12", [NEXT]);
    const missed = await one(
      `INSERT INTO contributions (member_id, contribution_period_id, number_of_heads_snapshot, head_value_snapshot, expected_amount, status)
       SELECT $1, id, 1, 500, 500, 'no_contribution' FROM contribution_periods WHERE year = $2 AND month = 12 AND cutoff_number = 2 RETURNING id`, [cora.id, NEXT]);
    await db.query("INSERT INTO system_settings (setting_key, setting_value) VALUES ('december_month', '1')");
    const paidBefore = await all("SELECT id, actual_amount, status FROM contributions WHERE actual_amount > 0 ORDER BY id");
    await db.query(fs.readFileSync(path.join(__dirname, '../src/migrations/015_december_per_member.sql'), 'utf8'));
    const dates = await all('SELECT year, opens_on, due_date FROM contribution_periods WHERE month = 12 ORDER BY year, cutoff_number');
    assert.deepEqual(dates, [
      { year: 2020, opens_on: '2020-01-01', due_date: '2020-01-15' }, // long past: unchanged
      ...[1, 2].map(() => ({ year: NEXT, opens_on: `${NEXT}-11-16`, due_date: `${NEXT}-11-30` })),
    ]);
    assert.equal((await one('SELECT status FROM contributions WHERE id = $1', [missed.id])).status, 'pending');
    assert.deepEqual(await all("SELECT id, actual_amount, status FROM contributions WHERE actual_amount > 0 ORDER BY id"), paidBefore);
    assert.equal((await one("SELECT COUNT(*)::int n FROM system_settings WHERE setting_key LIKE 'december%'")).n, 0);
  });

  if (process.env.SHOW_SERVER) console.log(h.serverLog());
  h.stopServer();
  await require('../src/config/db').pool.end();
  await db.end();
  process.exitCode = run.summary() ? 1 : 0;
}

main().catch((err) => {
  console.error(err);
  h.stopServer();
  process.exit(1);
});
