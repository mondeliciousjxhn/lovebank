// Phase 14 API tests: advance contributions, Heads locked during a cycle, dashboard trends.
//   npm run test:api            (in the backend folder)
//
// The tests use today's real date. The advance tests use the NEXT cycle (Y + 1) as the first
// cycle, like the real system before January 2027, so every one of its cutoffs is in the future.
const assert = require('assert/strict');
const h = require('./helpers/testServer');
const { cycleYearOf } = require('../src/utils/dates');

const PASS = 'Passw0rd!x';
const run = h.createRunner();
let db;
const one = async (sql, params = []) => (await db.query(sql, params)).rows[0];
const cents = (v) => Math.round(Number(v) * 100);
const setFirstCycle = (y) => db.query("UPDATE system_settings SET setting_value = $1 WHERE setting_key = 'cycle_start_year'", [String(y)]);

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
  const Y = cycleYearOf(today);
  // The latest cycle with a cutoff already past due (16-31 Dec and 1-15 Jan: the one before Y).
  const BY = today < `${today.slice(0, 4)}-01-16` ? Number(today.slice(0, 4)) - 1 : Number(today.slice(0, 4));
  const NEXT = Y + 1;
  await setFirstCycle(NEXT);

  const newMember = async (first, heads, username) => {
    const r = await admin.post('/members', { first_name: first, last_name: 'Advance', number_of_heads: heads, username, password: 'TempPass123' });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    return r.body.member;
  };
  const A = await newMember('Ana', 2, 'advA'); // 2 Heads x 500 = 1,000 per cutoff; 24,000 for the cycle
  const B = await newMember('Bo', 1, 'advB');
  const member = h.api(await h.loginAndActivate('advA', 'TempPass123', PASS));
  const cashOf = async () => cents((await admin.get('/cash/summary')).body.balance);

  run.section('Advance contributions');
  await run.check('the limit is Heads x head value x 24 cutoffs; members cannot use the staff form', async () => {
    const r = await mod.get(`/members/${A.id}/advance`);
    assert.equal(r.status, 200);
    assert.equal(r.body.cycle_year, NEXT);
    assert.equal(r.body.cutoffs, 24);
    assert.equal(r.body.per_cutoff, '1000.00');
    assert.equal(r.body.cycle_total, '24000.00');
    assert.equal(r.body.max_advance, '24000.00');
    assert.equal((await member.get(`/members/${A.id}/advance`)).status, 403);
    assert.equal((await member.post(`/members/${A.id}/advance`, { amount: '100', payment_date: today, payment_method: 'cash' })).status, 403);
  });

  await run.check('more than the limit is refused and nothing is saved', async () => {
    const before = await cashOf();
    const r = await mod.post(`/members/${A.id}/advance`, { amount: '24000.01', payment_date: today, payment_method: 'cash' });
    assert.equal(r.status, 400);
    assert.equal(r.body.code, 'ADVANCE_LIMIT');
    assert.match(r.body.message, /24,000\.00/);
    assert.equal((await one('SELECT COUNT(*)::int n FROM contribution_advances')).n, 0);
    assert.equal(await cashOf(), before);
  });

  let first;
  await run.check('an advance pays the next cutoffs straight away, each with a receipt and cash row', async () => {
    const before = await cashOf();
    const r = await mod.post(`/members/${A.id}/advance`, {
      amount: '2500', payment_date: today, payment_method: 'gcash', reference_number: 'GC-ADV-1', remarks: 'Paid ahead',
    });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    first = r.body;
    assert.deepEqual(r.body.allocations.map((a) => [a.cutoff_date, a.amount, a.status]), [
      [`${NEXT}-01-15`, '1000.00', 'paid'],
      [`${NEXT}-01-31`, '1000.00', 'paid'],
      [`${NEXT}-02-15`, '500.00', 'partial'],
    ]);
    const receipts = r.body.allocations.map((a) => a.receipt_number);
    assert.equal(new Set(receipts).size, 3);
    assert.ok(receipts.every((n) => /^AV-\d{4}-\d{6}$/.test(n)));
    assert.equal(await cashOf() - before, 250000);
    const refs = (await db.query('SELECT reference_number FROM contribution_payments WHERE advance_id = $1 ORDER BY id', [r.body.advance_id])).rows;
    assert.deepEqual(refs.map((x) => x.reference_number), ['GC-ADV-1', null, null]);
    assert.equal(r.body.summary.paid, '2500.00');
    assert.equal(r.body.summary.max_advance, '21500.00');
    assert.equal(r.body.summary.paid_up_to, `${NEXT}-01-31`);
  });

  await run.check('other members do not get the future cutoffs early (even after generation runs)', async () => {
    assert.equal((await admin.post('/contributions/generate')).status < 300, true);
    const { n } = await one(
      'SELECT COUNT(*)::int n FROM contributions c JOIN contribution_periods p ON p.id = c.contribution_period_id WHERE c.member_id = $1 AND p.year = $2',
      [B.id, NEXT]
    );
    assert.equal(n, 0);
    const p = await one('SELECT opens_on::text FROM contribution_periods WHERE year = $1 AND month = 2 AND cutoff_number = 1', [NEXT]);
    assert.equal(p.opens_on, `${NEXT}-02-01`);
  });

  await run.check('the same reference number cannot be used twice', async () => {
    const r = await mod.post(`/members/${A.id}/advance`, { amount: '100', payment_date: today, payment_method: 'gcash', reference_number: 'GC-ADV-1' });
    assert.equal(r.status, 409);
    assert.equal(r.body.code, 'DUPLICATE_REFERENCE');
  });

  await run.check('a payment date in the future is refused', async () => {
    const r = await mod.post(`/members/${A.id}/advance`, { amount: '100', payment_date: `${NEXT + 1}-01-01`, payment_method: 'cash' });
    assert.equal(r.status, 400);
    assert.equal(r.body.code, 'FUTURE_DATE');
  });

  await run.check('paying the rest reaches exactly 24,000; after that nothing more is accepted', async () => {
    const r = await mod.post(`/members/${A.id}/advance`, { amount: '21500', payment_date: today, payment_method: 'cash' });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.allocations[0].cutoff_date, `${NEXT}-02-15`);
    assert.equal(r.body.allocations[0].amount, '500.00');
    assert.equal(r.body.allocations.at(-1).cutoff_date, `${NEXT}-12-31`);
    assert.equal(r.body.summary.paid, '24000.00');
    assert.equal(r.body.summary.max_advance, '0.00');
    const total = await one(
      `SELECT SUM(c.actual_amount) paid, COUNT(*)::int n, BOOL_AND(c.status = 'paid') all_paid
         FROM contributions c JOIN contribution_periods p ON p.id = c.contribution_period_id
        WHERE c.member_id = $1 AND p.year = $2`, [A.id, NEXT]);
    assert.equal(total.paid, '24000.00');
    assert.equal(total.n, 24);
    assert.equal(total.all_paid, true);
    const again = await mod.post(`/members/${A.id}/advance`, { amount: '1', payment_date: today, payment_method: 'cash' });
    assert.equal(again.status, 409);
    assert.equal(again.body.code, 'ADVANCE_FULL');
  });

  await run.check('a normal payment on an advance-paid cutoff is refused (never more than expected)', async () => {
    const c = await one(
      'SELECT c.id FROM contributions c JOIN contribution_periods p ON p.id = c.contribution_period_id WHERE c.member_id = $1 AND p.year = $2 AND p.month = 6 AND p.cutoff_number = 1',
      [A.id, NEXT]);
    const r = await mod.post(`/contributions/${c.id}/payments`, { amount: '1', payment_date: today, payment_method: 'cash' });
    assert.equal(r.status, 409);
    assert.equal(r.body.code, 'ALREADY_PAID');
  });

  await run.check('reconciliation stays OK; the audit log records the advance', async () => {
    assert.equal((await mod.get('/reports/financial-summary')).body.meta.reconciliation, 'OK');
    const log = await one("SELECT * FROM audit_logs WHERE action = 'record_advance_payment' ORDER BY id LIMIT 1");
    assert.equal(log.new_values.amount, '2500.00');
    assert.equal(log.new_values.cutoffs.length, 3);
  });

  await run.check('the member sees their cycle progress on their dashboard', async () => {
    const r = await member.get('/dashboard/member');
    assert.equal(r.status, 200);
    assert.equal(r.body.cycleProgress.cycle_year, NEXT);
    assert.equal(r.body.cycleProgress.paid, '24000.00');
    assert.equal(r.body.cycleProgress.cycle_total, '24000.00');
    assert.equal(r.body.cycleProgress.paid_up_to, `${NEXT}-12-31`);
  });

  await run.check('voiding one advance cutoff payment frees that amount again', async () => {
    const p = await one('SELECT id FROM contribution_payments WHERE advance_id = $1 ORDER BY id LIMIT 1', [first.advance_id]);
    assert.equal((await mod.post(`/contributions/payments/${p.id}/void`, { reason: 'Recorded twice' })).status, 200);
    const s = (await mod.get(`/members/${A.id}/advance`)).body;
    assert.equal(s.max_advance, '1000.00');
    assert.equal(s.paid_up_to, null);
    assert.equal(s.advances.length, 2);
    assert.equal(s.advances.find((a) => a.id === first.advance_id).still_valid, '1500.00');
    assert.equal((await mod.get('/reports/financial-summary')).body.meta.reconciliation, 'OK');
  });

  await run.check('inactive members cannot pay in advance', async () => {
    assert.equal((await admin.patch(`/members/${B.id}/status`, { status: 'inactive' })).status, 200);
    const r = await mod.post(`/members/${B.id}/advance`, { amount: '100', payment_date: today, payment_method: 'cash' });
    assert.equal(r.status, 409);
    assert.equal(r.body.code, 'MEMBER_INACTIVE');
    await admin.patch(`/members/${B.id}/status`, { status: 'active' });
  });

  await run.check('Fresh Start also deletes advance payments', async () => {
    const p = (await admin.get('/system/fresh-start')).body;
    assert.equal(p.deletes.find((d) => d.table === 'contribution_advances').count, 2);
  });

  run.section('Heads are locked while a cycle runs');
  await run.check('before the first cycle starts, Heads can be changed', async () => {
    const r = await admin.patch(`/members/${B.id}/heads`, { number_of_heads: 2, reason: 'Before the cycle' });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal((await admin.get(`/members/${B.id}`)).body.heads_locked, null);
  });
  const running = today.slice(5) <= '12-15'; // 16-31 December is between cycles
  await run.check('during a cycle, Heads cannot be changed (and the member page says why)', async () => {
    await setFirstCycle(Y);
    const r = await admin.patch(`/members/${B.id}/heads`, { number_of_heads: 3, reason: 'Try' });
    const detail = (await admin.get(`/members/${B.id}`)).body;
    if (running) {
      assert.equal(r.status, 409);
      assert.equal(r.body.code, 'HEADS_LOCKED');
      assert.match(detail.heads_locked, new RegExp(`${Y} cycle is running`));
      assert.equal((await one('SELECT number_of_heads FROM members WHERE id = $1', [B.id])).number_of_heads, 2);
    } else {
      assert.equal(r.status, 200);
    }
  });
  await run.check('after the cycle is closed, Heads can be changed again', async () => {
    const adminId = (await one("SELECT id FROM users WHERE username = 'admin1'")).id;
    await db.query(`INSERT INTO cycles (cycle_year, start_date, end_date, total_contributions, total_interest, total_heads,
                      dividend_per_head, total_deductions, total_net_payout, closed_by)
                    VALUES ($1, $2, $3, 0, 0, 0, 0, 0, 0, $4)`, [Y, `${Y}-01-01`, `${Y}-12-15`, adminId]);
    const r = await admin.patch(`/members/${B.id}/heads`, { number_of_heads: 1, reason: 'After closing' });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    await db.query('DELETE FROM cycles WHERE cycle_year = $1', [Y]);
  });

  run.section('Dashboard trends');
  await run.check('cash on hand per month ends at the current cash balance', async () => {
    const d = (await mod.get('/dashboard/staff')).body;
    assert.equal(d.charts.monthly.length, 12);
    assert.equal(d.charts.monthly.at(-1).cash_on_hand, (await admin.get('/cash/summary')).body.balance);
  });
  await run.check('members who are behind: missed cutoffs and overdue loans, most owed first', async () => {
    // Cora joined on 1 January of that cycle and paid nothing: every cutoff due so far is missed.
    await setFirstCycle(BY); // that cycle must be one the system runs
    const C = await newMember('Cora', 1, 'advC');
    await db.query('UPDATE members SET contribution_start_date = $1 WHERE id = $2', [`${BY}-01-01`, C.id]);
    await admin.post('/contributions/generate');
    const due = await one(
      `SELECT COUNT(*)::int n, SUM(c.expected_amount) owed FROM contributions c JOIN contribution_periods p ON p.id = c.contribution_period_id
        WHERE c.member_id = $1 AND p.due_date < $2::date`, [C.id, today]);
    const d = (await mod.get('/dashboard/staff')).body;
    const row = d.behind.rows.find((x) => x.member_id === C.id);
    assert.ok(due.n > 0);
    assert.equal(row.missed_cutoffs, due.n);
    assert.equal(row.contribution_owed, due.owed);
    assert.equal(row.overdue_loans, 0);
    assert.ok(d.behind.total >= 1);
    assert.equal((await member.get('/dashboard/staff')).status, 403);
  });
  await run.check('after the cycle is closed, its missed cutoffs no longer count as behind', async () => {
    const C = await one("SELECT m.id FROM members m JOIN users u ON u.id = m.user_id WHERE u.username = 'advC'");
    const adminId = (await one("SELECT id FROM users WHERE username = 'admin1'")).id;
    await db.query(`INSERT INTO cycles (cycle_year, start_date, end_date, total_contributions, total_interest, total_heads,
                      dividend_per_head, total_deductions, total_net_payout, closed_by)
                    VALUES ($1, $2, $3, 0, 0, 0, 0, 0, 0, $4)`, [BY, `${BY}-01-01`, `${BY}-12-15`, adminId]);
    const d = (await mod.get('/dashboard/staff')).body;
    assert.equal(d.behind.rows.find((x) => x.member_id === C.id), undefined);
    await db.query('DELETE FROM cycles WHERE cycle_year = $1', [BY]);
  });

  run.section('About page (Phase 15)');
  await run.check('the About address works without signing in and shares only the head value and the month for December', async () => {
    const res = await fetch(`${h.BASE}/about`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.deepEqual(Object.keys(body), ['head_value', 'december_month']);
    assert.equal(body.december_month, 11);
    assert.equal(body.head_value, '500.00');
    assert.equal((await admin.put('/settings/head-value', { value: '750', reason: 'About page test' })).status, 200);
    const after = await (await fetch(`${h.BASE}/about`)).json();
    assert.equal(after.head_value, '750.00');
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
