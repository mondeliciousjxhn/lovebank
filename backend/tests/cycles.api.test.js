// Phase 13 API tests: yearly cycles, December due dates, cycle figures and the year-end payout.
//   npm run test:api            (in the backend folder)
//
// The tests use today's real date. Y0 is the most recent cycle that has already ended
// (it can be closed); the current cycle is Y0 + 1.
const assert = require('assert/strict');
const h = require('./helpers/testServer');
const { cycleYearOf } = require('../src/utils/dates');

const PASS = 'Passw0rd!x';
const run = h.createRunner();
let db;
const one = async (sql, params = []) => (await db.query(sql, params)).rows[0];
const cents = (v) => Math.round(Number(v) * 100);
const peso = (c) => (c / 100).toFixed(2);

async function download(token, url) {
  const res = await fetch(`${h.BASE}${url}`, { headers: { Authorization: `Bearer ${token}` } });
  return { status: res.status, type: res.headers.get('content-type'), body: Buffer.from(await res.arrayBuffer()) };
}

async function main() {
  console.log(`Preparing test database "${h.TEST_DB}" ...`);
  await h.resetDatabase();
  h.seedUser('admin1', 'TempPass123', 'admin');
  h.seedUser('mod1', 'TempPass123', 'moderator');
  await h.startServer();
  db = h.testPool();

  const adminToken = await h.loginAndActivate('admin1', 'TempPass123', PASS);
  const admin = h.api(adminToken);
  const mod = h.api(await h.loginAndActivate('mod1', 'TempPass123', PASS));
  const { today } = await one("SELECT (NOW() AT TIME ZONE 'Asia/Manila')::date AS today");
  const Y0 = cycleYearOf(today) - 1;
  const Y1 = Y0 + 1;
  await db.query("UPDATE system_settings SET setting_value = $1 WHERE setting_key = 'cycle_start_year'", [String(Y0)]);

  const newMember = async (first, heads, username) => {
    const r = await admin.post('/members', {
      first_name: first, last_name: 'Cycle', number_of_heads: heads, username, password: 'TempPass123',
    });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    await db.query('UPDATE members SET contribution_start_date = $1 WHERE id = $2', [`${Y0 - 1}-06-01`, r.body.member.id]);
    return r.body.member;
  };
  // Remove anything generated with the real start date before moving it back.
  await db.query('DELETE FROM contributions');
  const A = await newMember('Alma', 2, 'cycA');
  const B = await newMember('Ben', 1, 'cycB');
  const C = await newMember('Cora', 1, 'cycC');
  await db.query('DELETE FROM contributions');
  const memberA = h.api(await h.loginAndActivate('cycA', 'TempPass123', PASS));
  const tokenB = await h.loginAndActivate('cycB', 'TempPass123', PASS);
  const memberB = h.api(tokenB);
  const tokenA = await h.loginAndActivate('cycA', PASS, PASS);

  await admin.put('/settings/loan', { max_active_loans_per_member: 10 });
  const opening = await admin.post('/cash/entries', {
    direction: 'in', amount: '100000', entry_date: `${Y0 - 1}-12-01`, reason: 'Opening balance',
  });
  assert.equal(opening.status, 201, JSON.stringify(opening.body));
  assert.equal((await admin.post('/contributions/generate')).status, 200);

  const cutoff = async (member, year, month, n) => (await one(
    `SELECT c.id FROM contributions c JOIN contribution_periods p ON p.id = c.contribution_period_id
      WHERE c.member_id = $1 AND p.year = $2 AND p.month = $3 AND p.cutoff_number = $4`,
    [member.id, year, month, n])).id;
  const pay = async (member, year, month, n, amount, date) => {
    const r = await mod.post(`/contributions/${await cutoff(member, year, month, n)}/payments`, {
      amount, payment_date: date, payment_method: 'cash',
    });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    return r.body;
  };
  const loan = async (member, principal, date, term) => {
    const r = await mod.post('/loans', {
      member_id: member.id, principal, loan_date: date, term_months: term, release_now: true, release_date: date,
    });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    return r.body.loan;
  };
  const payLoan = async (l, date) => {
    const r = await mod.post(`/loans/${l.id}/payments`, { amount: l.total_payable, payment_date: date, payment_method: 'cash' });
    assert.equal(r.status, 201, JSON.stringify(r.body));
  };

  // ---- the cycle's data
  await pay(A, Y0, 1, 1, '1000', `${Y0}-01-15`);
  await pay(A, Y0, 2, 1, '1000', `${Y0}-02-15`);
  await pay(A, Y0, 12, 2, '1000', `${Y0}-11-20`); // December, paid in November (on time)
  await pay(B, Y0, 1, 1, '500', `${Y0}-01-10`);
  const lateDec = await pay(B, Y0, 12, 1, '500', `${Y0}-12-05`); // December, paid after its due date, 15 November (late)
  await pay(C, Y0, 1, 1, '500', `${Y0}-01-15`);
  if (`${Y1}-01-15` <= today) await pay(A, Y1, 1, 1, '1000', `${Y1}-01-15`); // next cycle: not counted

  const LX = await loan(B, '800', `${Y0 - 1}-12-10`, 1); // before the first cycle (Y0): counts in Y0 (Phase 15.3)
  await payLoan(LX, `${Y0 - 1}-12-20`);
  const LB = await loan(B, '2000', `${Y0 - 1}-12-20`, 1); // 16-31 December: counts in Y0
  await payLoan(LB, `${Y0}-01-20`);
  const LA = await loan(A, '1000', `${Y0}-03-01`, 2);
  const LC = await loan(C, '5000', `${Y0}-06-01`, 5);
  const LN = await loan(A, '500', today, 1); // the current cycle's loan (A still owes it)

  // ---------------------------------------------------------------------------------------
  run.section('The cycle and December due dates');
  await run.check('no contribution records before the first cycle', async () => {
    assert.equal(Number((await one('SELECT COUNT(*) n FROM contribution_periods WHERE year < $1', [Y0])).n), 0);
    await db.query("UPDATE system_settings SET setting_value = $1 WHERE setting_key = 'cycle_start_year'", [String(Y0 + 5)]);
    const before = Number((await one('SELECT COUNT(*) n FROM contribution_periods')).n);
    await admin.post('/contributions/generate');
    assert.equal(Number((await one('SELECT COUNT(*) n FROM contribution_periods')).n), before);
    await db.query("UPDATE system_settings SET setting_value = $1 WHERE setting_key = 'cycle_start_year'", [String(Y0)]);
  });
  await run.check("December's two cutoffs are due with the two November cutoffs", async () => {
    const r = await db.query(
      'SELECT month, cutoff_number, cutoff_date, due_date FROM contribution_periods WHERE year = $1 AND month IN (11, 12) ORDER BY month, cutoff_number',
      [Y0]
    );
    assert.deepEqual(r.rows.map((x) => x.due_date), [`${Y0}-11-15`, `${Y0}-11-30`, `${Y0}-11-15`, `${Y0}-11-30`]);
    assert.deepEqual(r.rows.map((x) => x.cutoff_date), [`${Y0}-11-15`, `${Y0}-11-30`, `${Y0}-12-15`, `${Y0}-12-31`]);
  });
  await run.check('a December cutoff unpaid after its due date is "No Contribution"; paid in December is late', async () => {
    const s = await one('SELECT status FROM contributions WHERE id = $1', [await cutoff(C, Y0, 12, 2)]);
    assert.equal(s.status, 'no_contribution');
    const p = (await mod.get(`/contributions/payments?member_id=${B.id}&limit=50`)).body.payments
      .find((x) => x.payment_date === `${Y0}-12-05`);
    assert.equal(p.is_late, true);
    const onTime = (await mod.get(`/contributions/payments?member_id=${A.id}&limit=50`)).body.payments
      .find((x) => x.payment_date === `${Y0}-11-20`);
    assert.equal(onTime.is_late, false);
    assert.ok(lateDec);
  });

  // ---------------------------------------------------------------------------------------
  // Expected figures, from separate SQL.
  const loansY0 = (await db.query(
    `SELECT id, principal_amount, interest_amount, total_payable FROM loans
      WHERE status <> 'cancelled' AND release_date <= $1`,
    [`${Y0}-12-15`]
  )).rows;
  const interest = loansY0.reduce((s, l) => s + cents(l.interest_amount), 0);
  const principal = loansY0.reduce((s, l) => s + cents(l.principal_amount), 0);
  const balanceOf = async (id) => {
    const r = await one(
      `SELECT l.total_payable
              - COALESCE((SELECT SUM(amount) FROM loan_payments WHERE loan_id = l.id AND NOT is_void), 0)
              - COALESCE((SELECT SUM(amount) FROM loan_adjustments WHERE loan_id = l.id AND NOT is_void), 0) AS b
         FROM loans l WHERE l.id = $1`, [id]);
    return cents(r.b);
  };
  const perHead = Math.round(interest / 4); // dividend per head = total income interest / heads (Phase 15.4)
  const totalContrib = cents((await one(
    `SELECT SUM(cp.amount) s FROM contribution_payments cp JOIN contributions c ON c.id = cp.contribution_id
       JOIN contribution_periods p ON p.id = c.contribution_period_id WHERE NOT cp.is_void AND p.year = $1`, [Y0])).s);

  run.section('Cycle figures');
  let page;
  await run.check('first cycle: every loan released up to 15 Dec, earlier ones too', async () => {
    assert.deepEqual(loansY0.map((l) => l.id).sort(), [LX.id, LA.id, LB.id, LC.id].sort());
    page = (await mod.get(`/cycles/${Y0}/payouts`)).body;
    const f = page.figures;
    assert.equal(f.loans_count, 4);
    assert.equal(f.loans_from, null);
    assert.equal(f.loans_to, `${Y0}-12-15`);
    assert.equal(f.total_loans, peso(principal));
    assert.equal(f.total_loans, '8800.00');
    assert.equal(f.total_interest, peso(interest));
    assert.equal(f.total_loans_interest, peso(principal + interest));
    assert.equal(f.loans_paid, peso(cents(LB.total_payable) + cents(LX.total_payable)));
    assert.equal(f.loan_balance, peso(await balanceOf(LA.id) + await balanceOf(LC.id)));
  });
  await run.check('contributions: only payments for the cycle\'s cutoffs; heads; dividend per head', async () => {
    const f = page.figures;
    assert.equal(totalContrib, 450000);
    assert.equal(f.total_contributions, peso(totalContrib));
    assert.equal(f.total_heads, 4);
    assert.equal(f.dividend_per_head, peso(perHead));
    const cash = (await admin.get('/cash/summary')).body.balance;
    assert.equal(f.cash_on_hand, cash);
  });
  await run.check('payout per member = contributed + dividend (per head x heads) - loan balance (all open loans)', async () => {
    const row = (m) => page.members.find((x) => x.member_id === m.id || String(x.member_id) === String(m.id));
    const a = row(A);
    const shareA = perHead * 2; // dividend = dividend per head x heads
    const balA = await balanceOf(LA.id) + await balanceOf(LN.id);
    assert.equal(a.contributed, '3000.00');
    assert.equal(a.interest_share, peso(shareA));
    assert.equal(a.loan_balance, peso(balA));
    assert.equal(a.net_payout, peso(300000 + shareA - balA));
    const b = row(B);
    assert.equal(b.contributed, '1000.00');
    assert.equal(b.loan_deduction, '0.00');
    assert.equal(b.net_payout, peso(100000 + perHead));
    assert.equal(b.interest_share, peso(perHead));
    const c = row(C);
    const grossC = 50000 + perHead;
    assert.equal(c.loan_deduction, peso(grossC)); // the loan is bigger than the payout
    assert.equal(c.net_payout, '0.00');
    assert.equal(c.loan_left, peso(await balanceOf(LC.id) - grossC));
  });
  await run.check('staff dashboard shows the current cycle; Moderators see it', async () => {
    const d = (await mod.get('/dashboard/staff')).body;
    assert.equal(d.cycle.cycle_year, Y1);
    for (const k of ['total_loans', 'total_interest', 'total_loans_interest', 'loan_balance', 'loans_paid',
      'cash_on_hand', 'total_contributions', 'total_heads', 'dividend_per_head']) assert.ok(k in d.cycle, k);
    assert.equal(d.cycle.total_loans, '500.00'); // later cycles: 16 Dec to 15 Dec, only LN
    assert.equal(d.cycle.loans_count, 1);
    assert.equal(d.cycle.loans_from, `${Y0}-12-16`);
  });
  await run.check('members see no year-end payout at all (Phase 13.1): every cycle address is refused', async () => {
    assert.equal((await memberA.get('/cycles/current')).status, 403);
    assert.equal((await memberA.get(`/cycles/${Y0}/payouts`)).status, 403);
    assert.equal((await memberA.get('/cycles/mine')).status, 403);
    const d = (await memberA.get('/dashboard/member')).body;
    assert.ok(!('cycle' in d));
  });

  // ---------------------------------------------------------------------------------------
  run.section('Closing the cycle');
  await run.check('only an Admin can close; the current cycle and cycles before the first are refused', async () => {
    assert.equal((await mod.post(`/cycles/${Y0}/close`, { confirm: true })).status, 403);
    assert.equal((await admin.post(`/cycles/${Y0}/close`, {})).status, 422);
    const cur = await admin.post(`/cycles/${Y1}/close`, { confirm: true });
    assert.equal(cur.status, 409);
    assert.match(cur.body.message, /can be closed from/);
    assert.equal((await admin.post(`/cycles/${Y0 - 1}/close`, { confirm: true })).status, 409);
  });
  await run.check('refused while cash on hand is less than the payouts (nothing saved)', async () => {
    const cash = cents((await admin.get('/cash/summary')).body.balance);
    const out = await admin.post('/cash/entries', { direction: 'out', amount: peso(cash - 100), entry_date: today, reason: 'Bank deposit' });
    assert.equal(out.status, 201, JSON.stringify(out.body));
    const p = (await mod.get(`/cycles/${Y0}/payouts`)).body;
    assert.equal(p.can_close, false);
    assert.equal(p.cash_enough, false);
    const r = await admin.post(`/cycles/${Y0}/close`, { confirm: true });
    assert.equal(r.status, 409);
    assert.equal(r.body.code, 'NOT_ENOUGH_CASH');
    assert.equal(Number((await one('SELECT COUNT(*) n FROM cycles')).n), 0);
    assert.equal((await admin.post(`/cash/entries/${out.body.entry.id}/void`, { reason: 'Test only' })).status, 200);
    assert.equal((await mod.get(`/cycles/${Y0}/payouts`)).body.can_close, true);
  });

  let closed;
  let cashBefore;
  await run.check('two Admins closing at the same moment: exactly one succeeds', async () => {
    cashBefore = cents((await admin.get('/cash/summary')).body.balance);
    const admin2 = h.api(adminToken);
    const results = await Promise.all([admin.post(`/cycles/${Y0}/close`, { confirm: true }), admin2.post(`/cycles/${Y0}/close`, { confirm: true })]);
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409], JSON.stringify(results.map((r) => r.body)));
    closed = results.find((r) => r.status === 200).body;
    assert.equal(closed.status, 'closed');
    assert.equal(Number((await one('SELECT COUNT(*) n FROM cycle_payouts')).n), 3);
  });
  await run.check('loans are settled from the payout ("Deducted from payout", with a receipt)', async () => {
    const la = (await mod.get(`/loans/${LA.id}`)).body;
    assert.equal(la.loan.status, 'fully_paid');
    const ded = la.payments.find((p) => p.payment_method === 'payout_deduction');
    assert.ok(ded && ded.receipt_number, JSON.stringify(la.payments));
    assert.equal((await mod.get(`/loans/${LN.id}`)).body.loan.status, 'fully_paid');
    const lc = (await mod.get(`/loans/${LC.id}`)).body.loan;
    assert.notEqual(lc.status, 'fully_paid'); // the rest stays open
    assert.equal(peso(await balanceOf(LC.id)), closed.members.find((m) => m.member_number === C.member_number).loan_left);
  });
  await run.check('only the net payouts leave the cash ledger; reconciliation stays OK', async () => {
    const after = cents((await admin.get('/cash/summary')).body.balance);
    assert.equal(cashBefore - after, cents(closed.totals.net_payout));
    const fin = (await mod.get('/reports/financial-summary')).body;
    assert.equal(fin.meta.reconciliation, 'OK');
    const audit = await one("SELECT * FROM audit_logs WHERE action = 'close_cycle'");
    assert.equal(audit.new_values.net_payout, closed.totals.net_payout);
  });
  await run.check('closing again is refused; the closed cycle keeps its figures', async () => {
    const r = await admin.post(`/cycles/${Y0}/close`, { confirm: true });
    assert.equal(r.status, 409);
    const p = (await mod.get(`/cycles/${Y0}/payouts`)).body;
    assert.equal(p.status, 'closed');
    assert.equal(p.figures.dividend_per_head, page.figures.dividend_per_head);
    assert.match(p.members[0].voucher_number, new RegExp(`^PV-${Y0}-\\d{6}$`));
  });
  await run.check("the closed cycle's contributions can no longer change", async () => {
    const id = await cutoff(C, Y0, 3, 1);
    const r = await mod.post(`/contributions/${id}/payments`, { amount: '500', payment_date: today, payment_method: 'cash' });
    assert.equal(r.status, 409);
    assert.equal(r.body.code, 'CYCLE_CLOSED');
    const payId = (await one(
      `SELECT cp.id FROM contribution_payments cp JOIN contributions c ON c.id = cp.contribution_id WHERE c.member_id = $1 LIMIT 1`, [C.id])).id;
    assert.equal((await mod.post(`/contributions/payments/${payId}/void`, { reason: 'Wrong member' })).body.code, 'CYCLE_CLOSED');
    assert.equal((await mod.post(`/contributions/${id}/mark-no-contribution`, { remarks: 'x' })).status, 409);
  });
  await run.check('a payout deduction cannot be voided', async () => {
    const ded = (await mod.get(`/loans/${LA.id}`)).body.payments.find((p) => p.payment_method === 'payout_deduction');
    const r = await mod.post(`/loans/payments/${ded.id}/void`, { reason: 'Try it' });
    assert.equal(r.status, 409);
    assert.equal(r.body.code, 'PAYOUT_DEDUCTION');
  });

  run.section('Vouchers');
  const payoutOf = (m) => closed.members.find((x) => x.member_number === m.member_number);
  await run.check('staff print any voucher (PDF); members cannot, not even their own', async () => {
    const v = await download(adminToken, `/cycles/payouts/${payoutOf(A).id}/voucher`);
    assert.equal(v.status, 200);
    assert.equal(v.body.slice(0, 4).toString(), '%PDF');
    assert.equal((await download(tokenA, `/cycles/mine/payouts/${payoutOf(A).id}/voucher`)).status, 403);
    assert.equal((await download(tokenA, `/cycles/payouts/${payoutOf(A).id}/voucher`)).status, 403);
    assert.equal((await memberB.get('/cycles/mine')).status, 403);
  });
  await run.check('the payout list downloads as PDF and Excel', async () => {
    const pdf = await download(adminToken, `/cycles/${Y0}/payouts/export?format=pdf`);
    assert.equal(pdf.status, 200);
    assert.equal(pdf.body.slice(0, 4).toString(), '%PDF');
    const xlsx = await download(adminToken, `/cycles/${Y0}/payouts/export?format=xlsx`);
    assert.equal(xlsx.status, 200);
    assert.equal(xlsx.body.slice(0, 2).toString(), 'PK');
  });
  await run.check('voiding a voucher (Admin, with a reason) returns the cash; the loan settlement stays', async () => {
    const a = payoutOf(A);
    assert.equal((await mod.post(`/cycles/payouts/${a.id}/void`, { reason: 'Wrong amount' })).status, 403);
    assert.equal((await admin.post(`/cycles/payouts/${a.id}/void`, { reason: '' })).status, 422);
    const before = cents((await admin.get('/cash/summary')).body.balance);
    const r = await admin.post(`/cycles/payouts/${a.id}/void`, { reason: 'Wrong amount' });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const after = cents((await admin.get('/cash/summary')).body.balance);
    assert.equal(after - before, cents(a.net_payout));
    assert.equal((await mod.get(`/loans/${LA.id}`)).body.loan.status, 'fully_paid');
    assert.equal((await admin.post(`/cycles/payouts/${a.id}/void`, { reason: 'Again' })).status, 409);
    assert.equal((await mod.get('/reports/financial-summary')).body.meta.reconciliation, 'OK');
    const v = await download(adminToken, `/cycles/payouts/${a.id}/voucher`);
    assert.equal(v.status, 200);
  });

  if (process.env.SAMPLE_DIR) {
    const fs = require('fs');
    const path = require('path');
    fs.writeFileSync(path.join(process.env.SAMPLE_DIR, 'voucher.pdf'),
      (await download(adminToken, `/cycles/payouts/${payoutOf(C).id}/voucher`)).body);
    fs.writeFileSync(path.join(process.env.SAMPLE_DIR, 'voucher-void.pdf'),
      (await download(adminToken, `/cycles/payouts/${payoutOf(A).id}/voucher`)).body);
    fs.writeFileSync(path.join(process.env.SAMPLE_DIR, 'payouts.pdf'),
      (await download(adminToken, `/cycles/${Y0}/payouts/export?format=pdf`)).body);
  }
}

main()
  .catch((err) => {
    console.error(err);
    run.check('setup', () => { throw err; });
  })
  .finally(async () => {
    const failed = run.summary();
    if (db) await db.end();
    h.stopServer();
    if (failed) console.log(h.serverLog().slice(-3000));
    process.exit(failed ? 1 : 0);
  });
