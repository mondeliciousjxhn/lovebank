// Phase 5 API tests: loans, repayments, adjustments, cancel, applications, cash entries, settings.
// Runs against a real PostgreSQL test database (see tests/helpers/testServer.js for the safety rules).
//   npm run test:api            (in the backend folder)
const assert = require('assert/strict');
const h = require('./helpers/testServer');

const PASS = 'Passw0rd!x';
const run = h.createRunner();
let db;

const dayShift = async (days) =>
  (await db.query("SELECT ((NOW() AT TIME ZONE 'Asia/Manila')::date + $1::int) AS d", [days])).rows[0].d;
const monthsAgo = async (months) =>
  (await db.query(
    "SELECT ((NOW() AT TIME ZONE 'Asia/Manila')::date - make_interval(months => $1::int))::date AS d",
    [months]
  )).rows[0].d;
const count = async (sql, params = []) => Number((await db.query(sql, params)).rows[0].n);
const auditCount = async (action, recordId) =>
  count(
    `SELECT COUNT(*) AS n FROM audit_logs WHERE action = $1 ${recordId ? 'AND record_id = $2' : ''}`,
    recordId ? [action, recordId] : [action]
  );
const cashBalance = async () =>
  (await db.query(
    "SELECT COALESCE(SUM(CASE WHEN direction='in' THEN amount ELSE -amount END),0)::numeric(14,2)::text AS b FROM cash_transactions"
  )).rows[0].b;

async function main() {
  console.log(`Preparing test database "${h.TEST_DB}" ...`);
  await h.resetDatabase();
  h.seedUser('admin1', 'TempPass123', 'admin');
  h.seedUser('mod1', 'TempPass123', 'moderator');
  await h.startServer();
  db = h.testPool();

  const today = await dayShift(0);
  const tomorrow = await dayShift(1);
  const yesterday = await dayShift(-1);

  const adminToken = await h.loginAndActivate('admin1', 'TempPass123', PASS);
  const modToken = await h.loginAndActivate('mod1', 'TempPass123', PASS);
  const admin = h.api(adminToken);
  const mod = h.api(modToken);
  const anon = h.api();

  // Members A, B, C, D
  const members = {};
  for (const [key, name] of [['A', 'Ana'], ['B', 'Ben'], ['C', 'Cora'], ['D', 'Dino'], ['E', 'Eli']]) {
    const r = await admin.post('/members', {
      first_name: name, last_name: 'Tester', number_of_heads: 2, username: `member${key}`, password: 'TempPass123',
    });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    members[key] = r.body.member;
  }
  const memA = h.api(await h.loginAndActivate('memberA', 'TempPass123', PASS));
  const memB = h.api(await h.loginAndActivate('memberB', 'TempPass123', PASS));
  const memC = h.api(await h.loginAndActivate('memberC', 'TempPass123', PASS));
  const idA = members.A.id;
  const idB = members.B.id;
  const idC = members.C.id;
  const idD = members.D.id;
  const idE = members.E.id;

  const newLoan = (memberId, principal, extra = {}) => ({
    member_id: memberId, principal, loan_date: today, term_months: 6, ...extra,
  });

  // -------------------------------------------------------------------------------------
  run.section('Permissions');
  await run.check('no token -> 401 on loans, cash and loan settings', async () => {
    for (const url of ['/loans', '/loans/mine', '/cash/summary', '/settings/loan', '/loans/quote?principal=1000&term_months=2']) {
      assert.equal((await anon.get(url)).status, 401, url);
    }
  });
  await run.check('member cannot use staff loan endpoints', async () => {
    assert.equal((await memA.get('/loans')).status, 403);
    assert.equal((await memA.post('/loans', newLoan(idA, '1000'))).status, 403);
    assert.equal((await memA.get('/loans/payments')).status, 403);
    assert.equal((await memA.get('/loans/applications')).status, 403);
    assert.equal((await memA.get('/loans/1')).status, 403);
    assert.equal((await memA.post('/loans/1/payments', {})).status, 403);
    assert.equal((await memA.get('/cash/summary')).status, 403);
    assert.equal((await memA.get('/settings/loan')).status, 403);
  });
  await run.check('staff cannot use member-only endpoints', async () => {
    assert.equal((await admin.get('/loans/mine')).status, 403);
    assert.equal((await mod.post('/loans/mine/applications', { amount: '100', term_months: 1, purpose: 'xxx' })).status, 403);
  });
  await run.check('moderator: can read loan settings and cash summary, cannot change settings or add cash', async () => {
    assert.equal((await mod.get('/settings/loan')).status, 200);
    assert.equal((await mod.get('/cash/summary')).status, 200);
    assert.equal((await mod.put('/settings/loan', { default_interest_rate: '4' })).status, 403);
    assert.equal((await mod.get('/cash/entries')).status, 403);
    assert.equal(
      (await mod.post('/cash/entries', { direction: 'in', amount: '100', entry_date: today, reason: 'test' })).status,
      403
    );
  });

  // -------------------------------------------------------------------------------------
  run.section('Loan settings');
  await run.check('defaults: 3% flat per month, limit 3, canEdit for admin only', async () => {
    const a = await admin.get('/settings/loan');
    assert.equal(a.body.defaultInterestRate, '3');
    assert.equal(a.body.defaultInterestMethod, 'flat');
    assert.equal(a.body.maxActiveLoansPerMember, 3);
    assert.equal(a.body.canEdit, true);
    assert.equal((await mod.get('/settings/loan')).body.canEdit, false);
  });
  await run.check('validation: rate 101, rate 1.2345, limit 0, method "compound" -> 422', async () => {
    assert.equal((await admin.put('/settings/loan', { default_interest_rate: '101' })).status, 422);
    assert.equal((await admin.put('/settings/loan', { default_interest_rate: '1.2345' })).status, 422);
    assert.equal((await admin.put('/settings/loan', { max_active_loans_per_member: 0 })).status, 422);
    assert.equal((await admin.put('/settings/loan', { default_interest_method: 'compound' })).status, 422);
  });
  await run.check('no change -> 400 NO_CHANGE ("3.00" equals "3")', async () => {
    const r = await admin.put('/settings/loan', { default_interest_rate: '3.00' });
    assert.equal(r.status, 400);
    assert.equal(r.body.code, 'NO_CHANGE');
  });
  await run.check('change rate -> setting_history + audit; then change back', async () => {
    const before = await count("SELECT COUNT(*) AS n FROM setting_history WHERE setting_key='default_interest_rate'");
    const r = await admin.put('/settings/loan', { default_interest_rate: '2.5', reason: 'promo' });
    assert.equal(r.status, 200);
    assert.equal(r.body.defaultInterestRate, '2.5');
    assert.equal(await count("SELECT COUNT(*) AS n FROM setting_history WHERE setting_key='default_interest_rate'"), before + 1);
    assert.equal(await auditCount('change_loan_settings'), 1);
    assert.equal((await admin.put('/settings/loan', { default_interest_rate: '3' })).status, 200);
  });

  // -------------------------------------------------------------------------------------
  run.section('Quote / interest maths');
  await run.check('10,000 at 3% x 6 months = 1,800 interest, 11,800 total, last instalment takes the remainder', async () => {
    const r = await admin.get('/loans/quote?principal=10000&term_months=6&interest_rate=3&interest_method=flat&start_date=2026-01-31');
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.interest, '1800.00');
    assert.equal(r.body.total, '11800.00');
    assert.equal(r.body.installments.length, 6);
    assert.equal(r.body.installments[0].amount_due, '1966.66');
    assert.equal(r.body.installments[5].amount_due, '1966.70');
    assert.equal(r.body.installments[0].due_date, '2026-02-28'); // Jan 31 + 1 month
    assert.equal(r.body.installments[1].due_date, '2026-03-31');
    const sum = r.body.installments.reduce((s, i) => s + Math.round(Number(i.amount_due) * 100), 0);
    assert.equal(sum, 1180000);
  });
  await run.check('rounding: 1,234.56 at 3% x 1 month = 37.04 (37.0368 rounded half-up)', async () => {
    const r = await admin.get('/loans/quote?principal=1234.56&term_months=1&interest_rate=3');
    assert.equal(r.body.interest, '37.04');
    assert.equal(r.body.total, '1271.60');
  });
  await run.check('rounding: an exact half centavo rounds up (10.10 at 0.05% = 0.505 centavo -> 0.01)', async () => {
    assert.equal((await admin.get('/loans/quote?principal=1000.50&term_months=1&interest_rate=0.05')).body.interest, '0.50');
    assert.equal((await admin.get('/loans/quote?principal=10.10&term_months=1&interest_rate=0.05')).body.interest, '0.01');
  });
  await run.check('0% rate and "none" method -> no interest', async () => {
    assert.equal((await admin.get('/loans/quote?principal=5000&term_months=5&interest_rate=0')).body.interest, '0.00');
    const n = await admin.get('/loans/quote?principal=5000&term_months=5&interest_method=none&interest_rate=9');
    assert.equal(n.body.interest, '0.00');
    assert.equal(n.body.rate, '0');
  });
  await run.check('member quote always uses the default rate', async () => {
    const r = await memA.get('/loans/quote?principal=10000&term_months=2&interest_rate=0&interest_method=none');
    assert.equal(r.status, 200);
    assert.equal(r.body.interest, '600.00');
  });
  await run.check('quote validation: bad amount, bad term, tiny amount for long term', async () => {
    assert.equal((await admin.get('/loans/quote?principal=abc&term_months=2')).status, 400);
    assert.equal((await admin.get('/loans/quote?principal=100&term_months=61')).status, 400);
    assert.equal((await admin.get('/loans/quote?principal=100&term_months=2.5')).status, 400);
    assert.equal((await admin.get('/loans/quote?principal=5&term_months=12')).body.code, 'AMOUNT_TOO_SMALL');
  });

  // -------------------------------------------------------------------------------------
  run.section('Cash balance and manual cash entries');
  await run.check('cash starts at 0; release with no cash is refused and nothing is saved', async () => {
    assert.equal((await admin.get('/cash/summary')).body.balance, '0.00');
    const loansBefore = await count('SELECT COUNT(*) AS n FROM loans');
    const r = await admin.post('/loans', newLoan(idA, '1000', { release_now: true }));
    assert.equal(r.status, 409);
    assert.equal(r.body.code, 'INSUFFICIENT_CASH');
    assert.equal(await count('SELECT COUNT(*) AS n FROM loans'), loansBefore);
    assert.equal(await count("SELECT COUNT(*) AS n FROM audit_logs WHERE action='register_loan'"), 0);
  });
  await run.check('manual entry validation (direction, amount, future date, reason)', async () => {
    assert.equal((await admin.post('/cash/entries', { direction: 'sideways', amount: '1', entry_date: today, reason: 'abc' })).status, 422);
    assert.equal((await admin.post('/cash/entries', { direction: 'in', amount: '-1', entry_date: today, reason: 'abc' })).status, 422);
    assert.equal((await admin.post('/cash/entries', { direction: 'in', amount: '1', entry_date: today, reason: '' })).status, 422);
    assert.equal((await admin.post('/cash/entries', { direction: 'in', amount: '1', entry_date: tomorrow, reason: 'abc' })).status, 400);
  });
  await run.check('opening balance 50,000 -> manual_in ledger row, audit, balance 50,000', async () => {
    const r = await admin.post('/cash/entries', { direction: 'in', amount: '50000', entry_date: yesterday, reason: 'Opening balance' });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.summary.balance, '50000.00');
    assert.equal(await count("SELECT COUNT(*) AS n FROM cash_transactions WHERE transaction_type='manual_in'"), 1);
    assert.equal(await auditCount('manual_cash_in'), 1);
  });
  await run.check('cash out more than the balance -> 409; void of a mistaken entry reverses it', async () => {
    const big = await admin.post('/cash/entries', { direction: 'out', amount: '50000.01', entry_date: today, reason: 'too much' });
    assert.equal(big.status, 409);
    const wrong = await admin.post('/cash/entries', { direction: 'in', amount: '123', entry_date: today, reason: 'typo' });
    assert.equal(wrong.body.summary.balance, '50123.00');
    const v = await admin.post(`/cash/entries/${wrong.body.entry.id}/void`, { reason: 'typed wrong' });
    assert.equal(v.status, 200);
    assert.equal(v.body.summary.balance, '50000.00');
    assert.equal(v.body.entry.is_void, true);
    assert.equal((await admin.post(`/cash/entries/${wrong.body.entry.id}/void`, { reason: 'again' })).status, 409);
    const list = await admin.get('/cash/entries');
    assert.equal(list.body.entries.length, 2);
  });

  // -------------------------------------------------------------------------------------
  run.section('Register loan: validation');
  await run.check('missing/invalid fields -> 422', async () => {
    assert.equal((await admin.post('/loans', { principal: '1000', loan_date: today, term_months: 2 })).status, 422);
    for (const principal of ['abc', '-5', '1.234', '0', '1,000']) {
      assert.equal((await admin.post('/loans', newLoan(idA, principal))).status, 422, principal);
    }
    for (const term of [0, 61, 'x']) {
      assert.equal((await admin.post('/loans', newLoan(idA, '1000', { term_months: term }))).status, 422, String(term));
    }
    assert.equal((await admin.post('/loans', newLoan(idA, '1000', { interest_rate: '200' }))).status, 422);
    assert.equal((await admin.post('/loans', newLoan(idA, '1000', { interest_method: 'compound' }))).status, 422);
    assert.equal((await admin.post('/loans', newLoan(idA, '1000', { loan_date: '2026-02-30' }))).status, 422);
    assert.equal((await admin.post('/loans', newLoan(idA, '1000', { release_now: 'yes' }))).status, 422);
  });
  await run.check('future loan date -> 400; unknown member -> 404; too small for term -> 400', async () => {
    assert.equal((await admin.post('/loans', newLoan(idA, '1000', { loan_date: tomorrow }))).body.code, 'FUTURE_DATE');
    assert.equal((await admin.post('/loans', newLoan(999999, '1000'))).status, 404);
    assert.equal((await admin.post('/loans', newLoan(idA, '0.05', { term_months: 12 }))).body.code, 'AMOUNT_TOO_SMALL');
  });
  await run.check('inactive member -> 400 MEMBER_INACTIVE', async () => {
    assert.equal((await admin.patch(`/members/${idD}/status`, { status: 'inactive' })).status, 200);
    const r = await admin.post('/loans', newLoan(idD, '1000'));
    assert.equal(r.status, 400);
    assert.equal(r.body.code, 'MEMBER_INACTIVE');
  });

  // -------------------------------------------------------------------------------------
  run.section('Register and release');
  let loanA1;
  await run.check('moderator registers a pending loan: reference, interest and total from the server', async () => {
    const r = await mod.post('/loans', newLoan(idA, '10000', { remarks: 'Tuition' }));
    assert.equal(r.status, 201, JSON.stringify(r.body));
    loanA1 = r.body.loan;
    assert.match(loanA1.loan_reference, /^LN-\d{4}$/);
    assert.equal(loanA1.status, 'pending');
    assert.equal(loanA1.interest_amount, '1800.00');
    assert.equal(loanA1.total_payable, '11800.00');
    assert.equal(loanA1.balance, '11800.00');
    assert.equal(r.body.schedule.projected, true);
    assert.equal(r.body.schedule.installments.length, 6);
    assert.equal(r.body.ledger.length, 0);
    assert.equal(await count('SELECT COUNT(*) AS n FROM loan_installments WHERE loan_id=$1', [loanA1.id]), 0);
    assert.equal(await auditCount('register_loan', loanA1.id), 1);
  });
  await run.check('release: future date / before loan date -> 400', async () => {
    assert.equal((await mod.post(`/loans/${loanA1.id}/release`, { release_date: tomorrow })).body.code, 'FUTURE_DATE');
    assert.equal((await mod.post(`/loans/${loanA1.id}/release`, { release_date: yesterday })).body.code, 'BEFORE_LOAN_DATE');
  });
  await run.check('release: cash out 10,000, 6 instalments saved, status released, audit', async () => {
    const r = await mod.post(`/loans/${loanA1.id}/release`, {});
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.loan.status, 'released');
    assert.equal(r.body.loan.release_date, today);
    assert.equal(r.body.schedule.projected, false);
    assert.equal(r.body.ledger.length, 1);
    assert.equal(r.body.ledger[0].transaction_type, 'loan_release_out');
    assert.equal(r.body.ledger[0].direction, 'out');
    assert.equal(r.body.ledger[0].amount, '10000.00');
    assert.equal(await count('SELECT COUNT(*) AS n FROM loan_installments WHERE loan_id=$1', [loanA1.id]), 6);
    assert.equal(await cashBalance(), '40000.00');
    assert.equal(await auditCount('release_loan', loanA1.id), 1);
    assert.equal(r.body.schedule.nextDue.installment_number, 1);
  });
  await run.check('release again -> 409 NOT_PENDING', async () => {
    assert.equal((await mod.post(`/loans/${loanA1.id}/release`, {})).body.code, 'NOT_PENDING');
  });
  await run.check('instalment rows cannot be edited or deleted (database trigger)', async () => {
    await assert.rejects(db.query('UPDATE loan_installments SET amount_due = 1 WHERE loan_id = $1', [loanA1.id]));
    await assert.rejects(db.query('DELETE FROM loan_installments WHERE loan_id = $1', [loanA1.id]));
  });

  // -------------------------------------------------------------------------------------
  run.section('Repayments');
  await run.check('validation: method, amount, date', async () => {
    const base = { amount: '100', payment_date: today, payment_method: 'cash' };
    assert.equal((await mod.post(`/loans/${loanA1.id}/payments`, { ...base, payment_method: 'cheque' })).status, 422);
    assert.equal((await mod.post(`/loans/${loanA1.id}/payments`, { ...base, amount: '0' })).status, 422);
    assert.equal((await mod.post(`/loans/${loanA1.id}/payments`, { ...base, payment_date: 'today' })).status, 422);
    assert.equal((await mod.post(`/loans/${loanA1.id}/payments`, { ...base, payment_date: tomorrow })).body.code, 'FUTURE_DATE');
    assert.equal((await mod.post(`/loans/${loanA1.id}/payments`, { ...base, payment_date: yesterday })).body.code, 'BEFORE_RELEASE');
  });
  await run.check('overpayment by 1 centavo -> 400 OVERPAYMENT', async () => {
    const r = await mod.post(`/loans/${loanA1.id}/payments`, { amount: '11800.01', payment_date: today, payment_method: 'cash' });
    assert.equal(r.body.code, 'OVERPAYMENT');
  });
  let payA1;
  await run.check('valid payment 2,000 -> partially paid, ledger in, audit, instalment 1 paid', async () => {
    const r = await mod.post(`/loans/${loanA1.id}/payments`, {
      amount: '2000', payment_date: today, payment_method: 'gcash', reference_number: 'GC-001',
    });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.loan.status, 'partially_paid');
    assert.equal(r.body.loan.balance, '9800.00');
    assert.equal(r.body.schedule.installments[0].status, 'paid');
    assert.equal(r.body.schedule.installments[1].paid, '33.34');
    assert.equal(r.body.schedule.installments[1].status, 'partial');
    payA1 = r.body.payments[0];
    assert.equal(await cashBalance(), '42000.00');
    assert.equal(await auditCount('record_loan_payment', loanA1.id), 1);
  });
  await run.check('same payment again within 10 minutes -> 409 DUPLICATE_PAYMENT; confirm_duplicate records it', async () => {
    const body = { amount: '500', payment_date: today, payment_method: 'cash' };
    assert.equal((await mod.post(`/loans/${loanA1.id}/payments`, body)).status, 201);
    const dup = await mod.post(`/loans/${loanA1.id}/payments`, body);
    assert.equal(dup.status, 409);
    assert.equal(dup.body.code, 'DUPLICATE_PAYMENT');
    const ok = await mod.post(`/loans/${loanA1.id}/payments`, { ...body, confirm_duplicate: true });
    assert.equal(ok.status, 201);
    assert.equal(ok.body.loan.balance, '8800.00');
  });
  await run.check('reference number already used -> 409 DUPLICATE_REFERENCE', async () => {
    const r = await mod.post(`/loans/${loanA1.id}/payments`, {
      amount: '1', payment_date: today, payment_method: 'gcash', reference_number: 'GC-001',
    });
    assert.equal(r.body.code, 'DUPLICATE_REFERENCE');
  });
  await run.check('repayment on a pending loan -> 409 NOT_RELEASED', async () => {
    const p = await mod.post('/loans', newLoan(idB, '600', { term_months: 1 }));
    const r = await mod.post(`/loans/${p.body.loan.id}/payments`, { amount: '1', payment_date: today, payment_method: 'cash' });
    assert.equal(r.body.code, 'NOT_RELEASED');
    await mod.post(`/loans/${p.body.loan.id}/cancel`, { reason: 'test cleanup' });
  });

  // -------------------------------------------------------------------------------------
  run.section('Void a repayment');
  await run.check('reason required -> 422', async () => {
    assert.equal((await mod.post(`/loans/payments/${payA1.id}/void`, { reason: '' })).status, 422);
    assert.equal((await mod.post(`/loans/payments/${payA1.id}/void`, {})).status, 422);
  });
  await run.check('void: row kept, reversing ledger row dated today, balance and status recalculated, audit', async () => {
    const before = await cashBalance();
    const r = await mod.post(`/loans/payments/${payA1.id}/void`, { reason: 'Wrong amount' });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.loan.balance, '10800.00');
    const voided = r.body.payments.find((p) => p.id === payA1.id);
    assert.equal(voided.is_void, true);
    assert.equal(voided.void_reason, 'Wrong amount');
    const reversal = r.body.ledger.find((l) => l.reverses_id !== null);
    assert.ok(reversal, 'reversal row');
    assert.equal(reversal.direction, 'out');
    assert.equal(reversal.amount, '2000.00');
    assert.equal(reversal.transaction_date, today);
    assert.equal(Number(await cashBalance()), Number(before) - 2000);
    assert.equal(await auditCount('void_loan_payment', loanA1.id), 1);
  });
  await run.check('void again -> 409 ALREADY_VOID; unknown payment -> 404', async () => {
    assert.equal((await mod.post(`/loans/payments/${payA1.id}/void`, { reason: 'again' })).body.code, 'ALREADY_VOID');
    assert.equal((await mod.post('/loans/payments/999999/void', { reason: 'nope' })).status, 404);
  });
  await run.check('the reference of a voided payment can be used again', async () => {
    const r = await mod.post(`/loans/${loanA1.id}/payments`, {
      amount: '2000', payment_date: today, payment_method: 'gcash', reference_number: 'GC-001',
    });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.loan.balance, '8800.00');
  });

  // -------------------------------------------------------------------------------------
  run.section('Adjustments');
  await run.check('validation: zero, bad format, missing reason -> 422', async () => {
    assert.equal((await mod.post(`/loans/${loanA1.id}/adjustments`, { amount: '0', reason: 'x waiver' })).status, 422);
    assert.equal((await mod.post(`/loans/${loanA1.id}/adjustments`, { amount: '1.001', reason: 'x waiver' })).status, 422);
    assert.equal((await mod.post(`/loans/${loanA1.id}/adjustments`, { amount: '10' })).status, 422);
  });
  await run.check('positive adjustment larger than balance -> 400 BALANCE_BELOW_ZERO', async () => {
    const r = await mod.post(`/loans/${loanA1.id}/adjustments`, { amount: '8800.01', reason: 'too much' });
    assert.equal(r.body.code, 'BALANCE_BELOW_ZERO');
  });
  let chargeAdj;
  await run.check('waiver of 300 reduces the balance (no cash movement); charge of -150 adds to last instalment', async () => {
    const cashBefore = await cashBalance();
    const w = await mod.post(`/loans/${loanA1.id}/adjustments`, { amount: '300', reason: 'Interest waiver' });
    assert.equal(w.status, 201, JSON.stringify(w.body));
    assert.equal(w.body.loan.balance, '8500.00');
    const c = await mod.post(`/loans/${loanA1.id}/adjustments`, { amount: '-150', reason: 'Late fee agreed' });
    assert.equal(c.status, 201);
    assert.equal(c.body.loan.balance, '8650.00');
    assert.equal(c.body.schedule.installments[5].amount_due, '2116.70');
    chargeAdj = c.body.adjustments.find((a) => a.amount === '-150.00');
    assert.equal(await cashBalance(), cashBefore);
    assert.equal(await auditCount('add_loan_adjustment', loanA1.id), 2);
  });
  await run.check('adjustment on a pending loan -> 409 NOT_RELEASED', async () => {
    const p = await mod.post('/loans', newLoan(idB, '600', { term_months: 1 }));
    assert.equal((await mod.post(`/loans/${p.body.loan.id}/adjustments`, { amount: '1', reason: 'abc' })).body.code, 'NOT_RELEASED');
    await mod.post(`/loans/${p.body.loan.id}/cancel`, { reason: 'test cleanup' });
  });
  await run.check('pay the full balance -> fully paid; any further payment -> 409 ALREADY_PAID', async () => {
    const r = await mod.post(`/loans/${loanA1.id}/payments`, { amount: '8650', payment_date: today, payment_method: 'cash' });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.loan.status, 'fully_paid');
    assert.equal(r.body.loan.balance, '0.00');
    assert.ok(r.body.schedule.installments.every((i) => i.status === 'paid'));
    assert.equal(r.body.schedule.nextDue, null);
    const again = await mod.post(`/loans/${loanA1.id}/payments`, { amount: '1', payment_date: today, payment_method: 'cash' });
    assert.equal(again.body.code, 'ALREADY_PAID');
  });
  await run.check('voiding the -150 charge now would make the balance negative -> 400', async () => {
    const r = await mod.post(`/loans/adjustments/${chargeAdj.id}/void`, { reason: 'fee removed' });
    assert.equal(r.status, 400);
    assert.equal(r.body.code, 'BALANCE_BELOW_ZERO');
  });
  await run.check('voiding a payment on a fully paid loan reopens it', async () => {
    const detail = await mod.get(`/loans/${loanA1.id}`);
    const last = detail.body.payments.filter((p) => !p.is_void).pop();
    const r = await mod.post(`/loans/payments/${last.id}/void`, { reason: 'Bounced transfer' });
    assert.equal(r.body.loan.status, 'partially_paid');
    assert.equal(r.body.loan.balance, '8650.00');
  });
  await run.check('void the charge (allowed now), void reason required, void twice -> 409', async () => {
    assert.equal((await mod.post(`/loans/adjustments/${chargeAdj.id}/void`, {})).status, 422);
    const r = await mod.post(`/loans/adjustments/${chargeAdj.id}/void`, { reason: 'Fee removed' });
    assert.equal(r.status, 200);
    assert.equal(r.body.loan.balance, '8500.00');
    assert.equal(await auditCount('void_loan_adjustment', loanA1.id), 1);
    assert.equal((await mod.post(`/loans/adjustments/${chargeAdj.id}/void`, { reason: 'again' })).body.code, 'ALREADY_VOID');
  });
  await run.check('a waiver that brings the balance to exactly 0 makes it fully paid', async () => {
    const r = await mod.post(`/loans/${loanA1.id}/adjustments`, { amount: '8500', reason: 'Board write-off' });
    assert.equal(r.body.loan.status, 'fully_paid');
    assert.equal(r.body.loan.balance, '0.00');
  });

  // -------------------------------------------------------------------------------------
  run.section('Overdue');
  let overdueLoan;
  await run.check('loan released 4 months ago (6-month term) -> overdue at once, instalments 1-4 overdue', async () => {
    const start = await monthsAgo(4);
    const r = await mod.post('/loans', newLoan(idB, '6000', { loan_date: start, release_now: true }));
    assert.equal(r.status, 201, JSON.stringify(r.body));
    overdueLoan = r.body.loan;
    assert.equal(overdueLoan.release_date, start);
    const statuses = r.body.schedule.installments.map((i) => i.status);
    // instalment 4 falls due exactly today, which is not yet overdue
    assert.deepEqual(statuses, ['overdue', 'overdue', 'overdue', 'pending', 'pending', 'pending']);
    assert.equal(overdueLoan.status, 'overdue');
    const ledger = r.body.ledger[0];
    assert.equal(ledger.transaction_date, start);
  });
  await run.check('paying the 3 overdue instalments -> partially paid, not overdue', async () => {
    const r = await mod.post(`/loans/${overdueLoan.id}/payments`, { amount: '3540', payment_date: today, payment_method: 'cash' });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.loan.status, 'partially_paid');
  });
  await run.check('voiding it makes it overdue again', async () => {
    const d = await mod.get(`/loans/${overdueLoan.id}`);
    const r = await mod.post(`/loans/payments/${d.body.payments[0].id}/void`, { reason: 'test' });
    assert.equal(r.body.loan.status, 'overdue');
  });
  await run.check('a stale status is corrected when the loan list is refreshed', async () => {
    await db.query("UPDATE loans SET status = 'released' WHERE id = $1", [overdueLoan.id]);
    const r = await mod.get(`/loans/${overdueLoan.id}`);
    assert.equal(r.body.loan.status, 'overdue');
  });
  await run.check('an overdue loan does not block a new loan for the same member', async () => {
    const r = await mod.post('/loans', newLoan(idB, '1000', { term_months: 2 }));
    assert.equal(r.status, 201);
  });

  // -------------------------------------------------------------------------------------
  run.section('Cancel');
  await run.check('reason required -> 422', async () => {
    assert.equal((await mod.post(`/loans/${overdueLoan.id}/cancel`, {})).status, 422);
  });
  await run.check('cancel a pending loan: no ledger rows, audit', async () => {
    const p = await mod.post('/loans', newLoan(idC, '1200', { term_months: 2 }));
    const r = await mod.post(`/loans/${p.body.loan.id}/cancel`, { reason: 'Member changed mind' });
    assert.equal(r.status, 200);
    assert.equal(r.body.loan.status, 'cancelled');
    assert.equal(r.body.loan.cancel_reason, 'Member changed mind');
    assert.equal(r.body.ledger.length, 0);
    assert.equal(await auditCount('cancel_loan', p.body.loan.id), 1);
    assert.equal((await mod.post(`/loans/${p.body.loan.id}/cancel`, { reason: 'again' })).body.code, 'CANCELLED');
    assert.equal((await mod.post(`/loans/${p.body.loan.id}/release`, {})).body.code, 'NOT_PENDING');
  });
  await run.check('cancel a released loan with no payments: reversing ledger row puts cash back', async () => {
    const before = Number(await cashBalance());
    const p = await mod.post('/loans', newLoan(idC, '1500', { term_months: 3, release_now: true }));
    assert.equal(Number(await cashBalance()), before - 1500);
    const r = await mod.post(`/loans/${p.body.loan.id}/cancel`, { reason: 'Released by mistake' });
    assert.equal(r.status, 200);
    assert.equal(r.body.loan.status, 'cancelled');
    assert.equal(r.body.ledger.length, 2);
    assert.equal(r.body.ledger[1].direction, 'in');
    assert.equal(r.body.ledger[1].reverses_id, r.body.ledger[0].id);
    assert.equal(Number(await cashBalance()), before);
    assert.ok(r.body.schedule.installments.every((i) => i.status === 'cancelled'));
    const pay = await mod.post(`/loans/${p.body.loan.id}/payments`, { amount: '1', payment_date: today, payment_method: 'cash' });
    assert.equal(pay.body.code, 'CANCELLED');
  });
  await run.check('cancel a released loan that has payments -> 409 HAS_PAYMENTS (even voided-then-valid adjustments count)', async () => {
    const r = await mod.post(`/loans/${loanA1.id}/cancel`, { reason: 'try' });
    assert.equal(r.body.code, 'HAS_PAYMENTS');
  });

  // -------------------------------------------------------------------------------------
  run.section('Limit of unpaid loans per member');
  await run.check('member C: 3 unpaid loans allowed, the 4th -> 409 LOAN_LIMIT; cancelling one frees a slot', async () => {
    const made = [];
    for (let i = 0; i < 3; i += 1) {
      const r = await mod.post('/loans', newLoan(idC, '1000', { term_months: 2 }));
      assert.equal(r.status, 201, JSON.stringify(r.body));
      made.push(r.body.loan.id);
    }
    const fourth = await mod.post('/loans', newLoan(idC, '1000', { term_months: 2 }));
    assert.equal(fourth.status, 409);
    assert.equal(fourth.body.code, 'LOAN_LIMIT');
    await mod.post(`/loans/${made[0]}/cancel`, { reason: 'free a slot' });
    assert.equal((await mod.post('/loans', newLoan(idC, '1000', { term_months: 2 }))).status, 201);
  });
  await run.check('fully paid loans do not count toward the limit', async () => {
    // member A: loanA1 is fully paid; three new ones are fine
    for (let i = 0; i < 3; i += 1) {
      assert.equal((await mod.post('/loans', newLoan(idA, '700', { term_months: 1 }))).status, 201);
    }
    assert.equal((await mod.post('/loans', newLoan(idA, '700', { term_months: 1 }))).body.code, 'LOAN_LIMIT');
  });

  // -------------------------------------------------------------------------------------
  run.section('Concurrency');
  await run.check('5 simultaneous repayments of 2,000 on a 5,000 loan: exactly 2 succeed, balance 1,000', async () => {
    // free member B's slots: cancel B's pending loans
    const pend = await db.query("SELECT id FROM loans WHERE member_id=$1 AND status='pending'", [idB]);
    for (const row of pend.rows) await mod.post(`/loans/${row.id}/cancel`, { reason: 'cleanup' });
    const l = await mod.post('/loans', newLoan(idB, '5000', { term_months: 1, interest_method: 'none', release_now: true }));
    assert.equal(l.status, 201, JSON.stringify(l.body));
    const results = await Promise.all(
      [1, 2, 3, 4, 5].map((n) =>
        mod.post(`/loans/${l.body.loan.id}/payments`, {
          amount: '2000', payment_date: today, payment_method: 'cash', reference_number: `PAR-${n}`,
        })
      )
    );
    const ok = results.filter((r) => r.status === 201).length;
    assert.equal(ok, 2, results.map((r) => r.status).join(','));
    assert.ok(results.filter((r) => r.status !== 201).every((r) => r.body.code === 'OVERPAYMENT'));
    const d = await mod.get(`/loans/${l.body.loan.id}`);
    assert.equal(d.body.loan.balance, '1000.00');
    assert.equal(
      await count("SELECT COUNT(*) AS n FROM cash_transactions WHERE source_table='loan_payments' AND source_id IN (SELECT id FROM loan_payments WHERE loan_id=$1)", [l.body.loan.id]),
      2
    );
  });
  await run.check('2 simultaneous releases when cash covers only one: exactly 1 succeeds', async () => {
    const cash = Number(await cashBalance());
    const amount = (Math.floor(cash * 0.6 * 100) / 100).toFixed(2);
    const a = await mod.post('/loans', newLoan(idE, amount, { term_months: 1 }));
    const b = await mod.post('/loans', newLoan(idE, amount, { term_months: 1 }));
    assert.equal(a.status, 201, JSON.stringify(a.body));
    assert.equal(b.status, 201, JSON.stringify(b.body));
    const results = await Promise.all([
      mod.post(`/loans/${a.body.loan.id}/release`, {}),
      admin.post(`/loans/${b.body.loan.id}/release`, {}),
    ]);
    const statuses = results.map((r) => r.status).sort();
    assert.deepEqual(statuses, [200, 409]);
    assert.ok(Number(await cashBalance()) >= 0);
    const failed = results.find((r) => r.status === 409);
    assert.equal(failed.body.code, 'INSUFFICIENT_CASH');
    const pendingId = results[0].status === 409 ? a.body.loan.id : b.body.loan.id;
    await mod.post(`/loans/${pendingId}/cancel`, { reason: 'cleanup' });
  });
  await run.check('simultaneous void of the same payment: one succeeds, one 409, only one reversal', async () => {
    const l = await db.query("SELECT id FROM loans WHERE member_id=$1 AND status='partially_paid' ORDER BY id DESC LIMIT 1", [idB]);
    const p = await db.query('SELECT id FROM loan_payments WHERE loan_id=$1 AND is_void=FALSE LIMIT 1', [l.rows[0].id]);
    const results = await Promise.all([
      mod.post(`/loans/payments/${p.rows[0].id}/void`, { reason: 'race 1' }),
      admin.post(`/loans/payments/${p.rows[0].id}/void`, { reason: 'race 2' }),
    ]);
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
    assert.equal(
      await count("SELECT COUNT(*) AS n FROM cash_transactions WHERE source_table='loan_payments' AND source_id=$1 AND reverses_id IS NOT NULL", [p.rows[0].id]),
      1
    );
  });

  // -------------------------------------------------------------------------------------
  run.section('Member applications');
  let appA;
  await run.check('validation: purpose too short, term 0, bad amount -> 422', async () => {
    assert.equal((await memB.post('/loans/mine/applications', { amount: '1000', term_months: 2, purpose: 'x' })).status, 422);
    assert.equal((await memB.post('/loans/mine/applications', { amount: '1000', term_months: 0, purpose: 'School' })).status, 422);
    assert.equal((await memB.post('/loans/mine/applications', { amount: '1e3', term_months: 2, purpose: 'School' })).status, 422);
  });
  await run.check('member A has 3 unpaid loans -> 409 LOAN_LIMIT', async () => {
    const r = await memA.post('/loans/mine/applications', { amount: '1000', term_months: 2, purpose: 'Repairs' });
    assert.equal(r.body.code, 'LOAN_LIMIT');
  });
  await run.check('member B submits; a second one -> 409 OPEN_APPLICATION_EXISTS', async () => {
    const r = await memB.post('/loans/mine/applications', { amount: '3000', term_months: 3, purpose: 'School fees' });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    appA = r.body.application;
    assert.equal(appA.status, 'submitted');
    assert.equal(String(appA.member_id), String(idB));
    const again = await memB.post('/loans/mine/applications', { amount: '1000', term_months: 1, purpose: 'Other need' });
    assert.equal(again.body.code, 'OPEN_APPLICATION_EXISTS');
    assert.equal(await auditCount('submit_loan_application', appA.id), 1);
  });
  await run.check('member C cannot withdraw member B\'s application (404); staff see it waiting', async () => {
    assert.equal((await memC.post(`/loans/mine/applications/${appA.id}/withdraw`)).status, 404);
    const list = await mod.get('/loans/applications?status=submitted');
    assert.equal(list.body.waiting, 1);
    assert.equal(list.body.applications[0].id, appA.id);
  });
  await run.check('reject needs a note; rejected application cannot be approved; member sees the note', async () => {
    assert.equal((await mod.post(`/loans/applications/${appA.id}/reject`, {})).status, 422);
    const r = await mod.post(`/loans/applications/${appA.id}/reject`, { note: 'Please settle overdue first' });
    assert.equal(r.status, 200);
    assert.equal(r.body.application.status, 'rejected');
    assert.equal((await mod.post(`/loans/applications/${appA.id}/approve`, {})).body.code, 'NOT_SUBMITTED');
    const mine = await memB.get('/loans/mine/applications');
    assert.equal(mine.body.applications[0].review_note, 'Please settle overdue first');
    assert.equal(mine.body.waiting, undefined);
    assert.equal(await auditCount('reject_loan_application', appA.id), 1);
  });
  await run.check('withdraw own waiting application; withdraw again -> 409', async () => {
    const s = await memB.post('/loans/mine/applications', { amount: '2000', term_months: 2, purpose: 'Medicine' });
    const w = await memB.post(`/loans/mine/applications/${s.body.application.id}/withdraw`);
    assert.equal(w.status, 200);
    assert.equal(w.body.application.status, 'withdrawn');
    assert.equal((await memB.post(`/loans/mine/applications/${s.body.application.id}/withdraw`)).body.code, 'NOT_SUBMITTED');
  });
  await run.check('approve with release now but not enough cash -> 409, nothing saved, still waiting', async () => {
    const s = await memB.post('/loans/mine/applications', { amount: '9999999', term_months: 12, purpose: 'House' });
    assert.equal(s.status, 201, JSON.stringify(s.body));
    const loansBefore = await count('SELECT COUNT(*) AS n FROM loans');
    const r = await mod.post(`/loans/applications/${s.body.application.id}/approve`, { release_now: true });
    assert.equal(r.status, 409);
    assert.equal(r.body.code, 'INSUFFICIENT_CASH');
    assert.equal(await count('SELECT COUNT(*) AS n FROM loans'), loansBefore);
    const again = await mod.get(`/loans/applications/${s.body.application.id}`);
    assert.equal(again.body.application.status, 'submitted');
    // approve with a lower amount and release now
    const ok = await mod.post(`/loans/applications/${s.body.application.id}/approve`, {
      principal: '2500', term_months: 5, release_now: true, note: 'Approved at a lower amount',
    });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.equal(ok.body.application.status, 'approved');
    const loan = (await mod.get(`/loans/${ok.body.loanId}`)).body.loan;
    assert.equal(loan.principal_amount, '2500.00');
    assert.equal(loan.loan_term_months, 5);
    assert.equal(loan.interest_amount, '375.00');
    assert.equal(loan.status, 'released');
    assert.equal(String(loan.application_id), String(s.body.application.id));
    assert.equal(ok.body.application.loan_reference, loan.loan_reference);
    assert.equal(await auditCount('approve_loan_application', s.body.application.id), 1);
    assert.equal(await auditCount('release_loan', loan.id), 1);
  });

  // -------------------------------------------------------------------------------------
  run.section('Member isolation');
  await run.check('member sees only own loans; member_id in the URL is ignored', async () => {
    const r = await memA.get(`/loans/mine?member_id=${idB}&limit=100`);
    assert.equal(r.status, 200);
    assert.ok(r.body.loans.length > 0);
    assert.ok(r.body.loans.every((l) => String(l.member_id) === String(idA)));
    const p = await memA.get(`/loans/mine/payments?member_id=${idB}&include_void=true&limit=100`);
    assert.ok(p.body.payments.every((x) => String(x.member_id) === String(idA)));
  });
  await run.check('member opening someone else\'s loan -> 404; own loan has no ledger data', async () => {
    assert.equal((await memA.get(`/loans/mine/${overdueLoan.id}`)).status, 404);
    const own = await memA.get(`/loans/mine/${loanA1.id}`);
    assert.equal(own.status, 200);
    assert.equal(own.body.ledger, undefined);
    assert.ok(own.body.schedule.installments.length === 6);
  });

  // -------------------------------------------------------------------------------------
  run.section('Lists, filters and paging');
  await run.check('status filter "active" returns only released / partially paid / overdue', async () => {
    const r = await mod.get('/loans?status=active&limit=100');
    assert.ok(r.body.loans.length > 0);
    assert.ok(r.body.loans.every((l) => ['released', 'partially_paid', 'overdue'].includes(l.status)));
  });
  await run.check('search by reference and by name; paging; bad sort ignored; bad page -> page 1', async () => {
    const byRef = await mod.get(`/loans?q=${loanA1.loan_reference}`);
    assert.equal(byRef.body.loans.length, 1);
    const byName = await mod.get('/loans?q=cora');
    assert.ok(byName.body.loans.every((l) => l.first_name === 'Cora'));
    const page = await mod.get('/loans?limit=2&page=abc&sort=name;DROP TABLE loans&order=asc');
    assert.equal(page.status, 200);
    assert.equal(page.body.loans.length, 2);
    assert.equal(page.body.pagination.page, 1);
    assert.ok(page.body.pagination.totalPages >= 2);
    assert.equal((await mod.get('/loans?q=%25')).status, 200);
  });
  await run.check('summary totals match the database', async () => {
    const r = await mod.get('/loans');
    const s = r.body.summary;
    const dbOutstanding = (await db.query(`
      SELECT COALESCE(SUM(l.total_payable
             - COALESCE((SELECT SUM(amount) FROM loan_payments WHERE loan_id=l.id AND NOT is_void),0)
             - COALESCE((SELECT SUM(amount) FROM loan_adjustments WHERE loan_id=l.id AND NOT is_void),0)),0)::numeric(14,2)::text AS v
        FROM loans l WHERE l.status IN ('released','partially_paid','overdue')`)).rows[0].v;
    assert.equal(s.total_outstanding, dbOutstanding);
    const released = (await db.query(
      "SELECT COALESCE(SUM(principal_amount),0)::numeric(14,2)::text AS v FROM loans WHERE release_date IS NOT NULL AND status <> 'cancelled'"
    )).rows[0].v;
    assert.equal(s.total_released, released);
  });
  await run.check('payment records: voided hidden by default, shown with include_void; total excludes voided', async () => {
    const all = await mod.get('/loans/payments?include_void=true&limit=100');
    const valid = await mod.get('/loans/payments?limit=100');
    assert.ok(all.body.pagination.total > valid.body.pagination.total);
    assert.equal(all.body.totalCollected, valid.body.totalCollected);
    const dbTotal = (await db.query('SELECT COALESCE(SUM(amount),0)::numeric(14,2)::text AS v FROM loan_payments WHERE NOT is_void')).rows[0].v;
    assert.equal(valid.body.totalCollected, dbTotal);
  });

  // -------------------------------------------------------------------------------------
  run.section('Contributions still work and feed the same cash ledger');
  await run.check('record a contribution payment -> contribution_in ledger row', async () => {
    const list = await mod.get(`/contributions?member_id=${idA}&limit=5`);
    assert.equal(list.status, 200);
    const c = list.body.contributions[0];
    const r = await mod.post(`/contributions/${c.id}/payments`, { amount: '100', payment_date: today, payment_method: 'cash' });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(await count("SELECT COUNT(*) AS n FROM cash_transactions WHERE transaction_type='contribution_in'"), 1);
  });

  // -------------------------------------------------------------------------------------
  run.section('Money invariants');
  await run.check('cash ledger = contributions + repayments - releases (not cancelled) + manual in - manual out', async () => {
    const r = (await db.query(`
      SELECT
        (SELECT COALESCE(SUM(amount),0) FROM contribution_payments WHERE NOT is_void)
      + (SELECT COALESCE(SUM(amount),0) FROM loan_payments WHERE NOT is_void)
      - (SELECT COALESCE(SUM(principal_amount),0) FROM loans WHERE release_date IS NOT NULL AND status <> 'cancelled')
      + (SELECT COALESCE(SUM(amount),0) FROM manual_cash_entries WHERE NOT is_void AND direction='in')
      - (SELECT COALESCE(SUM(amount),0) FROM manual_cash_entries WHERE NOT is_void AND direction='out')
      AS expected`)).rows[0].expected;
    assert.equal(Number(await cashBalance()).toFixed(2), Number(r).toFixed(2));
    assert.equal((await admin.get('/cash/summary')).body.balance, await cashBalance());
  });
  await run.check('cash balance never negative; every void has exactly one reversal', async () => {
    assert.ok(Number(await cashBalance()) >= 0);
    const missing = await count(`
      SELECT COUNT(*) AS n FROM loan_payments lp WHERE lp.is_void AND NOT EXISTS (
        SELECT 1 FROM cash_transactions ct WHERE ct.source_table='loan_payments' AND ct.source_id=lp.id AND ct.reverses_id IS NOT NULL)`);
    assert.equal(missing, 0);
  });
  await run.check('every released loan: instalments add up to total payable; interest = principal x rate x months', async () => {
    const rows = (await db.query(`
      SELECT l.id, l.principal_amount, l.interest_rate, l.loan_term_months, l.interest_amount, l.total_payable,
             (SELECT SUM(amount_due) FROM loan_installments WHERE loan_id=l.id) AS sched,
             (SELECT COUNT(*) FROM loan_installments WHERE loan_id=l.id) AS n
        FROM loans l`)).rows;
    for (const l of rows) {
      const expectInterest = Math.round(Number(l.principal_amount) * 100 * Number(l.interest_rate) * l.loan_term_months / 100);
      assert.equal(Math.round(Number(l.interest_amount) * 100), expectInterest, `loan ${l.id}`);
      if (Number(l.n) > 0) {
        assert.equal(Number(l.n), l.loan_term_months);
        assert.equal(Number(l.sched).toFixed(2), Number(l.total_payable).toFixed(2), `loan ${l.id}`);
      }
    }
  });
  await run.check('no loan has a negative balance', async () => {
    const n = await count(`
      SELECT COUNT(*) AS n FROM loans l WHERE l.total_payable
        - COALESCE((SELECT SUM(amount) FROM loan_payments WHERE loan_id=l.id AND NOT is_void),0)
        - COALESCE((SELECT SUM(amount) FROM loan_adjustments WHERE loan_id=l.id AND NOT is_void),0) < 0`);
    assert.equal(n, 0);
  });
  await run.check('audit log is append-only', async () => {
    await assert.rejects(db.query('UPDATE audit_logs SET action = action'));
    await assert.rejects(db.query('DELETE FROM audit_logs'));
  });
  await run.check('every audit row from this phase has a user and an IP', async () => {
    const n = await count(`SELECT COUNT(*) AS n FROM audit_logs
      WHERE module IN ('loans','loan_applications','cash') AND (user_id IS NULL OR ip_address IS NULL)`);
    assert.equal(n, 0);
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
