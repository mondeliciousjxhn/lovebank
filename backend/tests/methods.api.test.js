// Phase 19 API tests: payment methods (Cash, GCash, MariBank, Bank Transfer) and the money
// received per method on the staff dashboard.
//   npm run test:api            (in the backend folder)
const assert = require('assert/strict');
const h = require('./helpers/testServer');
const { cycleYearOf } = require('../src/utils/dates');

const PASS = 'Passw0rd!x';
const run = h.createRunner();
let db;
const one = async (sql, params = []) => (await db.query(sql, params)).rows[0];
const cents = (v) => Math.round(Number(v) * 100);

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
  await db.query("UPDATE system_settings SET setting_value = $1 WHERE setting_key = 'cycle_start_year'", [String(cycleYearOf(today) + 1)]);
  const made = await admin.post('/members', { first_name: 'Mia', last_name: 'Method', number_of_heads: 2, username: 'meth1', password: 'TempPass123' });
  assert.equal(made.status, 201, JSON.stringify(made.body));
  const A = made.body.member;
  const member = h.api(await h.loginAndActivate('meth1', 'TempPass123', PASS));
  const advance = (method, amount = '1000') => mod.post(`/members/${A.id}/advance`, { amount, payment_date: today, payment_method: method });
  let loan;
  const repay = (method, amount) => mod.post(`/loans/${loan.id}/payments`, { amount, payment_date: today, payment_method: method });

  run.section('Payment methods');
  await run.check('Cash, GCash, MariBank and Bank Transfer are accepted for contributions and loans', async () => {
    for (const m of ['cash', 'gcash', 'maribank', 'bank_transfer']) assert.equal((await advance(m)).status, 201, m);
    // The loan needs cash on hand: the contributions above.
    loan = (await mod.post('/loans', { member_id: A.id, principal: '3000', loan_date: today, term_months: 3, release_now: true })).body.loan;
    for (const m of ['cash', 'gcash', 'maribank', 'bank_transfer']) {
      assert.equal((await repay(m, '100')).status, 201, m);
    }
  });
  await run.check('any other method is refused by the backend, and nothing is saved', async () => {
    const before = await one('SELECT (SELECT COUNT(*) FROM contribution_payments) + (SELECT COUNT(*) FROM loan_payments) AS n');
    for (const m of ['maya', 'other', 'payout_deduction', 'MariBank', '']) {
      assert.equal((await advance(m)).status, 422, m);
      assert.equal((await repay(m, '100')).status, 422, m);
    }
    const c = await one('SELECT id FROM contributions WHERE member_id = $1 LIMIT 1', [A.id]); // refused before the record is even read
    assert.equal((await mod.post(`/contributions/${c.id}/payments`, { amount: '1', payment_date: today, payment_method: 'maya' })).status, 422);
    assert.deepEqual(await one('SELECT (SELECT COUNT(*) FROM contribution_payments) + (SELECT COUNT(*) FROM loan_payments) AS n'), before);
  });

  run.section('Money received by method (staff dashboard)');
  // An old record with a method no longer offered, a voided payment and a payout deduction.
  await db.query("UPDATE contribution_payments SET payment_method = 'maya' WHERE id = (SELECT MIN(id) FROM contribution_payments WHERE payment_method = 'cash')");
  assert.equal((await repay('gcash', '50')).status, 201);
  const voided = await one('SELECT MAX(id) AS id FROM loan_payments');
  assert.equal((await mod.post(`/loans/payments/${voided.id}/void`, { reason: 'Bounced' })).status, 200);
  await db.query("UPDATE loan_payments SET payment_method = 'payout_deduction' WHERE id = (SELECT MIN(id) FROM loan_payments WHERE payment_method = 'cash')");
  const d = (await mod.get('/dashboard/staff')).body;
  const byMethod = Object.fromEntries(d.moneyIn.methods.map((r) => [r.method, r]));

  await run.check('each method shows this month: contributions, loan repayments and the total', async () => {
    assert.deepEqual(d.moneyIn.methods.map((r) => r.method), ['cash', 'gcash', 'maribank', 'bank_transfer', 'other']);
    assert.deepEqual([byMethod.cash.contributions_this_month, byMethod.cash.repayments_this_month, byMethod.cash.this_month], ['0.00', '0.00', '0.00']);
    assert.deepEqual([byMethod.gcash.contributions_this_month, byMethod.gcash.repayments_this_month, byMethod.gcash.this_month], ['1000.00', '100.00', '1100.00']);
    assert.equal(byMethod.maribank.this_month, '1100.00');
    assert.equal(byMethod.bank_transfer.this_month, '1100.00');
    assert.equal(byMethod.other.this_month, '1000.00'); // the old "maya" record
    assert.equal(byMethod.other.repayments_this_month, '0.00');
  });
  await run.check('the totals match the payment records; voids and payout deductions are left out', async () => {
    const sql = await one(
      `SELECT (SELECT SUM(amount) FROM contribution_payments WHERE is_void = FALSE)
            + (SELECT SUM(amount) FROM loan_payments WHERE is_void = FALSE AND payment_method <> 'payout_deduction') AS total`);
    assert.equal(d.moneyIn.totals.all_time, sql.total);
    assert.equal(d.moneyIn.totals.this_month, '4300.00');
    assert.equal(d.moneyIn.totals.contributions_this_month, d.cards.contributions_this_month);
    assert.equal(d.moneyIn.totals.last_month, '0.00');
  });
  await run.check('per month: 12 months, and this month adds up to the same per method', async () => {
    assert.equal(d.moneyIn.monthly.length, 12);
    const now = d.moneyIn.monthly.at(-1);
    assert.equal(now.month, today.slice(0, 7));
    for (const r of d.moneyIn.methods) assert.equal(now[r.method], r.this_month, r.method);
    assert.ok(d.moneyIn.monthly.slice(0, 11).every((r) => cents(r.cash) + cents(r.gcash) + cents(r.maribank) + cents(r.bank_transfer) + cents(r.other) === 0));
  });
  await run.check('"other" is not listed when nothing was paid with an old method', async () => {
    await db.query("UPDATE contribution_payments SET payment_method = 'cash' WHERE payment_method = 'maya'");
    assert.deepEqual((await mod.get('/dashboard/staff')).body.moneyIn.methods.map((r) => r.method), ['cash', 'gcash', 'maribank', 'bank_transfer']);
  });
  await run.check('members cannot see it', async () => {
    assert.equal((await member.get('/dashboard/staff')).status, 403);
    assert.equal((await member.get('/dashboard/member')).body.moneyIn, undefined);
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
