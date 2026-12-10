// Phase 13.1 API tests: Fresh Start (wipe the money records, keep logins, members and settings).
//   npm run test:api            (in the backend folder)
const assert = require('assert/strict');
const h = require('./helpers/testServer');

const PASS = 'Passw0rd!x';
const run = h.createRunner();
let db;
const one = async (sql, params = []) => (await db.query(sql, params)).rows[0];
const count = async (table) => Number((await one(`SELECT COUNT(*) n FROM ${table}`)).n);

const MONEY_TABLES = [
  'contributions', 'contribution_payments', 'contribution_periods', 'loans', 'loan_payments', 'loan_adjustments',
  'loan_installments', 'loan_applications', 'manual_cash_entries', 'cash_transactions', 'receipts', 'cycle_payouts', 'cycles',
];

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

  // ---- some data in every area
  const m = (await admin.post('/members', {
    first_name: 'Fe', last_name: 'Fresh', number_of_heads: 2, username: 'fresh1', password: 'TempPass123',
  })).body.member;
  const member = h.api(await h.loginAndActivate('fresh1', 'TempPass123', PASS));
  await admin.post('/cash/entries', { direction: 'in', amount: '50000', entry_date: today, reason: 'Opening balance' });
  const contribution = (await one('SELECT id FROM contributions WHERE member_id = $1 ORDER BY id LIMIT 1', [m.id]));
  assert.ok(contribution, 'a contribution record exists');
  assert.equal((await mod.post(`/contributions/${contribution.id}/payments`, {
    amount: '200', payment_date: today, payment_method: 'cash',
  })).status, 201);
  const loan = (await mod.post('/loans', {
    member_id: m.id, principal: '3000', loan_date: today, term_months: 3, release_now: true,
  })).body.loan;
  assert.equal((await mod.post(`/loans/${loan.id}/payments`, { amount: '100', payment_date: today, payment_method: 'cash' })).status, 201);
  assert.equal((await member.post('/loans/mine/applications', { amount: '1000', term_months: 2, purpose: 'School' })).status, 201);
  const adminUser = await one("SELECT id FROM users WHERE username = 'admin1'");
  await db.query(
    `INSERT INTO cycles (cycle_year, start_date, end_date, total_contributions, total_interest, total_heads,
                         dividend_per_head, total_deductions, total_net_payout, closed_by)
     VALUES (2001, '2001-01-01', '2001-12-15', 0, 0, 0, 0, 0, 0, $1)`, [adminUser.id]);
  await admin.put('/settings/loan', { loan_approval_required: true });

  const lastReceipt = await one('SELECT MAX(sequence) s, MAX(receipt_year) y FROM receipts');
  const lastLoanRef = loan.loan_reference;
  const users = await count('users');
  const members = await count('members');
  const settings = (await db.query('SELECT setting_key, setting_value FROM system_settings ORDER BY setting_key')).rows;
  const auditBefore = await count('audit_logs');

  run.section('Who can use it');
  await run.check('only an Admin: Moderators and members are refused', async () => {
    assert.equal((await mod.get('/system/fresh-start')).status, 403);
    assert.equal((await mod.post('/system/fresh-start', { phrase: 'FRESH START', password: PASS })).status, 403);
    assert.equal((await member.post('/system/fresh-start', { phrase: 'FRESH START', password: PASS })).status, 403);
  });
  await run.check('the preview counts what would be deleted', async () => {
    const p = (await admin.get('/system/fresh-start')).body;
    for (const t of MONEY_TABLES) {
      assert.equal(p.deletes.find((d) => d.table === t).count, await count(t), t);
    }
    assert.equal(p.keeps.users, users);
    assert.equal(p.deletes.find((d) => d.table === 'loans').count, 1);
    assert.equal(p.deletes.find((d) => d.table === 'loan_applications').count, 1);
  });
  await run.check('a wrong phrase or wrong password deletes nothing (and does not log the Admin out)', async () => {
    const before = await count('cash_transactions');
    const r1 = await admin.post('/system/fresh-start', { phrase: 'fresh start', password: PASS });
    assert.equal(r1.status, 400);
    assert.equal(r1.body.code, 'WRONG_PHRASE');
    const r2 = await admin.post('/system/fresh-start', { phrase: 'FRESH START', password: 'not-my-password' });
    assert.equal(r2.status, 400);
    assert.equal(r2.body.code, 'WRONG_PASSWORD');
    assert.equal((await admin.post('/system/fresh-start', { phrase: 'FRESH START' })).status, 422);
    assert.equal(await count('cash_transactions'), before);
    assert.equal((await admin.get('/system/fresh-start')).status, 200);
  });

  run.section('Fresh Start (audit logs kept)');
  await run.check('all money records are deleted', async () => {
    const r = await admin.post('/system/fresh-start', { phrase: 'FRESH START', password: PASS });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.audit_logs_cleared, false);
    for (const t of MONEY_TABLES) assert.equal(await count(t), 0, t);
    assert.equal(r.body.deleted.loans, 1);
    assert.equal(r.body.deleted.loan_applications, 1);
  });
  await run.check('logins, members and settings are kept; everyone can still log in', async () => {
    assert.equal(await count('users'), users);
    assert.equal(await count('members'), members);
    assert.deepEqual((await db.query('SELECT setting_key, setting_value FROM system_settings ORDER BY setting_key')).rows, settings);
    assert.equal((await h.api().post('/auth/login', { username: 'fresh1', password: PASS })).status, 200);
    assert.equal((await mod.get('/members')).status, 200);
    assert.equal((await member.get('/dashboard/member')).status, 200);
  });
  await run.check('old audit logs are kept and the reset is recorded', async () => {
    assert.ok(await count('audit_logs') > auditBefore);
    const log = await one("SELECT * FROM audit_logs WHERE action = 'fresh_start'");
    assert.equal(log.new_values.deleted.loans, 1);
    assert.equal(log.new_values.audit_logs_cleared, false);
  });
  await run.check('cash is ₱0 and the reconciliation is OK; dashboards work', async () => {
    assert.equal((await admin.get('/cash/summary')).body.balance, '0.00');
    assert.equal((await mod.get('/reports/financial-summary')).body.meta.reconciliation, 'OK');
    const d = (await mod.get('/dashboard/staff')).body;
    assert.equal(d.cards.loans_released, '0.00');
  });
  await run.check('new receipts and loans continue the numbering', async () => {
    await admin.post('/contributions/generate');
    const c = await one('SELECT id FROM contributions WHERE member_id = $1 ORDER BY id LIMIT 1', [m.id]);
    assert.ok(c, 'contribution records are created again');
    assert.equal((await mod.post(`/contributions/${c.id}/payments`, { amount: '200', payment_date: today, payment_method: 'cash' })).status, 201);
    const rc = await one('SELECT * FROM receipts');
    assert.equal(rc.receipt_year, lastReceipt.y);
    assert.equal(rc.sequence, lastReceipt.s + 1);
    await admin.put('/settings/loan', { loan_approval_required: false });
    const l = (await mod.post('/loans', { member_id: m.id, principal: '500', loan_date: today, term_months: 1 })).body.loan;
    assert.ok(l.loan_reference > lastLoanRef, `${l.loan_reference} after ${lastLoanRef}`);
  });

  run.section('Fresh Start (audit logs cleared)');
  await run.check('with the tick-box, only the Fresh Start entry remains in the audit logs', async () => {
    const r = await admin.post('/system/fresh-start', { phrase: 'FRESH START', password: PASS, clear_audit_logs: true });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.audit_logs_cleared, true);
    const logs = (await db.query('SELECT action, new_values FROM audit_logs')).rows;
    assert.equal(logs.length, 1);
    assert.equal(logs[0].action, 'fresh_start');
    assert.equal(logs[0].new_values.audit_logs_cleared, true);
    for (const t of MONEY_TABLES) assert.equal(await count(t), 0, t);
  });
  await run.check('audit logs still cannot be edited or deleted one by one', async () => {
    await assert.rejects(db.query('DELETE FROM audit_logs'));
  });

  h.stopServer();
  await db.end();
  process.exitCode = run.summary() ? 1 : 0;
}

main().catch((err) => {
  console.error(err);
  console.error(h.serverLog());
  h.stopServer();
  process.exit(1);
});
