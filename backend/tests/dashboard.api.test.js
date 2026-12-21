// Phase 6 API tests: staff and member dashboards. Every number is checked against a separate SQL
// calculation (often via a different route, e.g. the cash ledger instead of the source tables).
//   npm run test:api            (in the backend folder; runs after the loan tests)
const assert = require('assert/strict');
const h = require('./helpers/testServer');

const PASS = 'Passw0rd!x';
const run = h.createRunner();
let db;

const one = async (sql, params = []) => (await db.query(sql, params)).rows[0];
const money = async (sql, params = []) => Number((await one(sql, params)).v).toFixed(2);

async function main() {
  console.log(`Preparing test database "${h.TEST_DB}" ...`);
  await h.resetDatabase();
  h.seedUser('admin1', 'TempPass123', 'admin');
  h.seedUser('mod1', 'TempPass123', 'moderator');
  await h.startServer();
  db = h.testPool();

  const admin = h.api(await h.loginAndActivate('admin1', 'TempPass123', PASS));
  const mod = h.api(await h.loginAndActivate('mod1', 'TempPass123', PASS));
  const anon = h.api();
  const { today } = await one("SELECT (NOW() AT TIME ZONE 'Asia/Manila')::date AS today");
  const ago = async (expr) => (await one(`SELECT ((NOW() AT TIME ZONE 'Asia/Manila')::date - INTERVAL '${expr}')::date AS d`)).d;

  const ids = {};
  for (const [key, name, heads] of [['A', 'Ana', 2], ['B', 'Ben', 3]]) {
    const r = await admin.post('/members', {
      first_name: name, last_name: 'Dash', number_of_heads: heads, username: `dash${key}`, password: 'TempPass123',
    });
    ids[key] = r.body.member.id;
  }
  const memA = h.api(await h.loginAndActivate('dashA', 'TempPass123', PASS));
  const memB = h.api(await h.loginAndActivate('dashB', 'TempPass123', PASS));

  // History: members started 3 months ago, so past cutoffs exist.
  const start = await ago('3 months');
  await db.query('UPDATE members SET contribution_start_date = $1', [start]);
  await admin.post('/contributions/generate');

  // Pay some cutoffs (fully, partly, late), void one payment.
  const cA = (await mod.get(`/contributions?member_id=${ids.A}&limit=100&sort=cutoff_date&order=asc`)).body.contributions;
  const cB = (await mod.get(`/contributions?member_id=${ids.B}&limit=100&sort=cutoff_date&order=asc`)).body.contributions;
  const payDate = (c) => (c.cutoff_date <= today ? c.cutoff_date : today);
  await mod.post(`/contributions/${cA[0].id}/payments`, { amount: cA[0].expected_amount, payment_date: payDate(cA[0]), payment_method: 'cash' });
  await mod.post(`/contributions/${cA[1].id}/payments`, { amount: '300', payment_date: payDate(cA[1]), payment_method: 'cash' });
  await mod.post(`/contributions/${cB[0].id}/payments`, { amount: cB[0].expected_amount, payment_date: today, payment_method: 'gcash' }); // late
  const toVoid = await mod.post(`/contributions/${cB[1].id}/payments`, { amount: '100', payment_date: payDate(cB[1]), payment_method: 'cash' });
  await mod.post(`/contributions/payments/${toVoid.body.payments[0].id}/void`, { reason: 'Recorded twice' });

  // Cash and loans: one released 2 months ago, one today, one cancelled, one pending, one overdue.
  await admin.post('/cash/entries', { direction: 'in', amount: '100000', entry_date: await ago('4 months'), reason: 'Opening balance' });
  const l1 = (await mod.post('/loans', { member_id: ids.A, principal: '10000', loan_date: await ago('2 months'), term_months: 6, release_now: true })).body.loan;
  const l2 = (await mod.post('/loans', { member_id: ids.B, principal: '5000', loan_date: today, term_months: 5, release_now: true })).body.loan;
  const l3 = (await mod.post('/loans', { member_id: ids.B, principal: '2000', loan_date: today, term_months: 2, release_now: true })).body.loan;
  await mod.post(`/loans/${l3.id}/cancel`, { reason: 'Wrong member' });
  await mod.post('/loans', { member_id: ids.B, principal: '1500', loan_date: today, term_months: 3 });
  await mod.post(`/loans/${l1.id}/payments`, { amount: '1000', payment_date: today, payment_method: 'cash' });
  const lp = await mod.post(`/loans/${l2.id}/payments`, { amount: '700', payment_date: today, payment_method: 'cash' });
  await mod.post(`/loans/payments/${lp.body.payments[0].id}/void`, { reason: 'Bounced' });
  await mod.post(`/loans/${l2.id}/adjustments`, { amount: '50', reason: 'Goodwill waiver' });
  await memA.post('/loans/mine/applications', { amount: '3000', term_months: 3, purpose: 'Repairs' });

  // -------------------------------------------------------------------------------------
  run.section('Permissions');
  await run.check('no token -> 401; member -> 403 on staff; staff -> 403 on member', async () => {
    assert.equal((await anon.get('/dashboard/staff')).status, 401);
    assert.equal((await anon.get('/dashboard/member')).status, 401);
    assert.equal((await memA.get('/dashboard/staff')).status, 403);
    assert.equal((await admin.get('/dashboard/member')).status, 403);
    assert.equal((await mod.get('/dashboard/member')).status, 403);
    assert.equal((await mod.get('/dashboard/staff')).status, 200);
  });

  // -------------------------------------------------------------------------------------
  run.section('Staff dashboard cards');
  const staff = (await mod.get('/dashboard/staff')).body;
  const c = staff.cards;
  await run.check('contributions collected = valid payments = net contribution_in in the ledger', async () => {
    assert.equal(c.contributions_collected, await money('SELECT SUM(amount) v FROM contribution_payments WHERE NOT is_void'));
    assert.equal(c.contributions_collected, await money(
      "SELECT SUM(CASE WHEN direction='in' THEN amount ELSE -amount END) v FROM cash_transactions WHERE transaction_type='contribution_in'"));
  });
  await run.check('loans released = principal of released, not-cancelled loans = net loan_release_out in the ledger', async () => {
    assert.equal(c.loans_released, '15000.00');
    assert.equal(c.loans_released, await money(
      "SELECT SUM(CASE WHEN direction='out' THEN amount ELSE -amount END) v FROM cash_transactions WHERE transaction_type='loan_release_out'"));
  });
  await run.check('repayments collected = valid repayments = net loan_repayment_in in the ledger', async () => {
    assert.equal(c.repayments_collected, '1000.00');
    assert.equal(c.repayments_collected, await money(
      "SELECT SUM(CASE WHEN direction='in' THEN amount ELSE -amount END) v FROM cash_transactions WHERE transaction_type='loan_repayment_in'"));
  });
  await run.check('outstanding loans = the loan list total (11,800 - 1,000) + (5,750 - 50)', async () => {
    assert.equal(c.outstanding_loans, '16500.00');
    assert.equal(c.outstanding_loans, (await mod.get('/loans')).body.summary.total_outstanding);
  });
  await run.check('cash balance = ledger = cash summary; it is NOT contributions minus outstanding loans', async () => {
    assert.equal(c.cash_balance, (await admin.get('/cash/summary')).body.balance);
    const expected = (100000 + Number(c.contributions_collected) - 15000 + 1000).toFixed(2);
    assert.equal(c.cash_balance, expected);
    assert.notEqual(c.cash_balance, (Number(c.contributions_collected) - Number(c.outstanding_loans)).toFixed(2));
  });
  await run.check('this month (Manila): contributions by payment date, loans by release date', async () => {
    const { monthStart, monthEnd } = staff.month;
    assert.equal(monthStart, `${today.slice(0, 7)}-01`);
    assert.equal(c.contributions_this_month, await money(
      'SELECT COALESCE(SUM(amount),0) v FROM contribution_payments WHERE NOT is_void AND payment_date BETWEEN $1 AND $2', [monthStart, monthEnd]));
    assert.equal(c.loans_released_this_month, '5000.00');
  });
  await run.check('counts: active members, active/overdue loans, applications waiting, no-contribution and partial', async () => {
    assert.equal(c.active_members, 2);
    assert.equal(c.active_loans, 2);
    assert.equal(c.overdue_loans, Number((await one("SELECT COUNT(*) n FROM loans WHERE status='overdue'")).n));
    assert.equal(c.applications_waiting, 1);
    assert.equal(c.no_contribution_total, Number((await one("SELECT COUNT(*) n FROM contributions WHERE status='no_contribution'")).n));
    assert.equal(c.partial_total, Number((await one("SELECT COUNT(*) n FROM contributions WHERE status='partial'")).n));
    assert.ok(c.partial_total >= 1);
    assert.equal(c.no_contribution_this_month, Number((await one(
      "SELECT COUNT(*) n FROM contributions c JOIN contribution_periods p ON p.id=c.contribution_period_id WHERE c.status='no_contribution' AND p.due_date BETWEEN $1 AND $2",
      [staff.month.monthStart, staff.month.monthEnd])).n));
  });

  // -------------------------------------------------------------------------------------
  run.section('Staff dashboard charts and activity');
  await run.check('12 months, oldest first, ending this month; zero months included', async () => {
    const m = staff.charts.monthly;
    assert.equal(m.length, 12);
    assert.equal(m[11].month, today.slice(0, 7));
    assert.ok(m.every((r, i) => i === 0 || r.month > m[i - 1].month));
  });
  await run.check('monthly sums match the cards (all data is within 12 months)', async () => {
    const sum = (k) => staff.charts.monthly.reduce((s, r) => s + Math.round(Number(r[k]) * 100), 0) / 100;
    assert.equal(sum('contributions').toFixed(2), c.contributions_collected);
    assert.equal(sum('loan_releases').toFixed(2), c.loans_released);
    assert.equal(sum('loan_repayments').toFixed(2), c.repayments_collected);
    const twoMonthsAgo = (await ago('2 months')).slice(0, 7);
    assert.equal(staff.charts.monthly.find((r) => r.month === twoMonthsAgo).loan_releases, '10000.00');
  });
  await run.check('collection performance: expected/actual per cutoff equal the contribution records', async () => {
    assert.ok(staff.charts.collectionPerformance.length > 0 && staff.charts.collectionPerformance.length <= 12);
    for (const p of staff.charts.collectionPerformance) {
      const r = await one('SELECT SUM(expected_amount) e, SUM(actual_amount) a FROM contributions WHERE contribution_period_id=$1', [p.id]);
      assert.equal(p.expected, Number(r.e).toFixed(2));
      assert.equal(p.actual, Number(r.a).toFixed(2));
    }
  });
  await run.check('status breakdowns add up', async () => {
    const loanTotal = staff.charts.loanStatus.reduce((s, r) => s + r.count, 0);
    assert.equal(loanTotal, Number((await one('SELECT COUNT(*) n FROM loans')).n));
    assert.equal(staff.charts.loanStatus.find((r) => r.status === 'cancelled').count, 1);
    const contribTotal = staff.charts.contributionStatus.reduce((s, r) => s + r.count, 0);
    assert.equal(contribTotal, Number((await one('SELECT COUNT(*) n FROM contributions')).n));
  });
  await run.check('recent activity lists members, payments, releases, repayments and corrections', async () => {
    const r = staff.recent;
    assert.equal(r.newMembers.length, 2);
    assert.ok(r.contributions.length >= 3);
    assert.equal(r.loanReleases.length, 2); // the cancelled release is not listed as a release
    assert.equal(r.loanRepayments.length, 1);
    const kinds = r.corrections.map((x) => x.kind).sort();
    assert.deepEqual(kinds, ['contribution_payment', 'loan_cancelled', 'loan_payment'].sort());
    assert.ok(r.corrections.every((x) => x.reason && x.by_username === 'mod1'));
  });

  // -------------------------------------------------------------------------------------
  run.section('Member dashboard');
  const dA = (await memA.get('/dashboard/member')).body;
  const dB = (await memB.get('/dashboard/member')).body;
  await run.check('member A sees own profile and contribution values', async () => {
    assert.equal(String(dA.member.id), String(ids.A));
    assert.equal(dA.member.number_of_heads, 2);
    assert.equal(dA.contribution.headValue, '500.00');
    assert.equal(dA.contribution.perCutoff, '1000.00');
    assert.equal(dA.contribution.monthly, '2000.00');
  });
  await run.check('totals are member A\'s own (equal SQL filtered by member)', async () => {
    assert.equal(dA.cards.total_contributed, await money(
      'SELECT COALESCE(SUM(cp.amount),0) v FROM contribution_payments cp JOIN contributions c ON c.id=cp.contribution_id WHERE c.member_id=$1 AND NOT cp.is_void', [ids.A]));
    assert.equal(dA.cards.total_loan_received, '10000.00');
    assert.equal(dA.cards.total_loan_paid, '1000.00');
    assert.equal(dA.cards.outstanding_balance, '10800.00');
    assert.equal(dA.cards.missed_cutoffs, Number((await one("SELECT COUNT(*) n FROM contributions WHERE member_id=$1 AND status='no_contribution'", [ids.A])).n));
    assert.equal(dA.cards.partial_cutoffs, 1);
  });
  await run.check('member B: cancelled loan and voided payment not counted; waiver reduces balance', async () => {
    assert.equal(dB.cards.total_loan_received, '5000.00');
    assert.equal(dB.cards.total_loan_paid, '0.00');
    assert.equal(dB.cards.outstanding_balance, '5700.00');
    assert.notEqual(dA.cards.total_contributed, dB.cards.total_contributed);
  });
  await run.check('next contribution cutoff and next instalment', async () => {
    const day = Number(today.slice(8, 10));
    const month = Number(today.slice(5, 7));
    // Phase 13: in December the next due date is 15 January (December's cutoffs were due earlier).
    if (month === 12) assert.equal(dA.nextCutoff.date, `${Number(today.slice(0, 4)) + 1}-01-15`);
    else if (day <= 15) assert.equal(dA.nextCutoff.date, `${today.slice(0, 7)}-15`);
    else assert.equal(dA.nextCutoff.cutoff_number, 2);
    // In November (the month for December) two cutoffs are due together.
    const cutoffs = dA.nextCutoff.date.slice(5, 7) === '11' ? 2 : 1;
    assert.equal(dA.nextCutoff.cutoffs_due, cutoffs);
    assert.equal(dA.nextCutoff.expected, (1000 * cutoffs).toFixed(2));
    const loan = (await memA.get(`/loans/mine/${l1.id}`)).body;
    assert.deepEqual(
      { d: dA.nextInstallment.due_date, a: dA.nextInstallment.amount },
      { d: loan.schedule.nextDue.due_date, a: loan.schedule.nextDue.amount }
    );
    assert.equal(dA.nextInstallment.loan_reference, l1.loan_reference);
  });
  await run.check('member charts: 12 months; this month loan balance = outstanding balance; earlier months = before release', async () => {
    assert.equal(dA.charts.monthly.length, 12);
    assert.equal(dA.charts.loanBalance.length, 12);
    assert.equal(dA.charts.loanBalance[11].balance, dA.cards.outstanding_balance);
    const releaseMonth = l1.release_date.slice(0, 7);
    for (const r of dA.charts.loanBalance) {
      if (r.month < releaseMonth) assert.equal(r.balance, '0.00', r.month);
    }
    assert.equal(dA.charts.loanBalance.find((r) => r.month === releaseMonth).balance, '11800.00');
    const paidSum = dA.charts.monthly.reduce((s, r) => s + Math.round(Number(r.paid) * 100), 0) / 100;
    assert.equal(paidSum.toFixed(2), dA.cards.total_contributed);
  });
  await run.check('member collection performance only contains member A\'s cutoffs', async () => {
    for (const p of dA.charts.collectionPerformance) {
      const r = await one('SELECT SUM(expected_amount) e FROM contributions WHERE contribution_period_id=$1 AND member_id=$2', [p.id, ids.A]);
      assert.equal(p.expected, Number(r.e).toFixed(2));
    }
  });
  await run.check('dashboard responses are fast enough (< 1.5 s each)', async () => {
    for (const [client, url] of [[mod, '/dashboard/staff'], [memA, '/dashboard/member']]) {
      const t0 = Date.now();
      assert.equal((await client.get(url)).status, 200);
      assert.ok(Date.now() - t0 < 1500, `${url} took ${Date.now() - t0} ms`);
    }
  });
}

main()
  .catch((err) => {
    console.error('\nTest run crashed:', err);
    console.error(h.serverLog());
    process.exitCode = 1;
  })
  .finally(async () => {
    const failed = run.summary();
    if (failed) process.exitCode = 1;
    if (db) await db.end();
    h.stopServer();
  });
