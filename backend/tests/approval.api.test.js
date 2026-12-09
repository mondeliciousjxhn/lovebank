// Phase 12 API tests: the loan approval workflow (switch, approve, reject, release rules).
//   npm run test:api            (in the backend folder)
const assert = require('assert/strict');
const h = require('./helpers/testServer');

const PASS = 'Passw0rd!x';
const run = h.createRunner();
let db;
const one = async (sql, params = []) => (await db.query(sql, params)).rows[0];

async function main() {
  console.log(`Preparing test database "${h.TEST_DB}" ...`);
  await h.resetDatabase();
  h.seedUser('admin1', 'TempPass123', 'admin');
  h.seedUser('mod1', 'TempPass123', 'moderator');
  h.seedUser('mod2', 'TempPass123', 'moderator');
  await h.startServer();
  db = h.testPool();

  const admin = h.api(await h.loginAndActivate('admin1', 'TempPass123', PASS));
  const mod = h.api(await h.loginAndActivate('mod1', 'TempPass123', PASS));
  const mod2 = h.api(await h.loginAndActivate('mod2', 'TempPass123', PASS));
  const { today } = await one("SELECT (NOW() AT TIME ZONE 'Asia/Manila')::date AS today");

  const m = (await admin.post('/members', {
    first_name: 'Ana', last_name: 'Approval', number_of_heads: 1, username: 'apprA', password: 'TempPass123',
  })).body.member;
  const memberToken = await h.loginAndActivate('apprA', 'TempPass123', PASS);
  const member = h.api(memberToken);
  await admin.put('/settings/loan', { max_active_loans_per_member: 10 });
  await admin.post('/cash/entries', { direction: 'in', amount: '100000', entry_date: today, reason: 'Opening balance' });
  const register = (client, extra = {}) => client.post('/loans', {
    member_id: m.id, principal: '1000', loan_date: today, term_months: 2, ...extra,
  });
  const audit = async (action) => (await db.query(
    'SELECT * FROM audit_logs WHERE action = $1 ORDER BY id DESC LIMIT 1', [action])).rows[0];

  run.section('Switch off (the default): nothing changes');
  await run.check('the setting starts off and is shown to staff', async () => {
    const s = await mod.get('/settings/loan');
    assert.equal(s.status, 200);
    assert.equal(s.body.loanApprovalRequired, false);
  });
  await run.check('a loan can be registered and released at once, as before', async () => {
    const r = await register(mod, { release_now: true });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.loan.status, 'released');
  });
  await run.check('a pending loan can be released without approval', async () => {
    const r = await register(mod);
    const rel = await mod.post(`/loans/${r.body.loan.id}/release`, {});
    assert.equal(rel.status, 200, JSON.stringify(rel.body));
  });

  run.section('Turning the switch on');
  await run.check('only an Admin can turn it on, and the change is audited', async () => {
    assert.equal((await mod.put('/settings/loan', { loan_approval_required: true })).status, 403);
    assert.equal((await admin.put('/settings/loan', { loan_approval_required: 'yes' })).status, 422);
    const r = await admin.put('/settings/loan', { loan_approval_required: true, reason: 'Two-step loans' });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.loanApprovalRequired, true);
    const log = await audit('change_loan_settings');
    assert.equal(log.new_values.loan_approval_required, 'true');
    const d = await mod.get('/dashboard/staff');
    assert.equal(d.body.cards.loan_approval_required, true);
  });

  const loans = {};
  run.section('Switch on: approve before release');
  await run.check('"release now" is refused and nothing is saved', async () => {
    const before = Number((await one('SELECT COUNT(*) AS n FROM loans')).n);
    const r = await register(mod, { release_now: true });
    assert.equal(r.status, 409);
    assert.equal(r.body.code, 'APPROVAL_REQUIRED');
    assert.equal(Number((await one('SELECT COUNT(*) AS n FROM loans')).n), before);
  });
  await run.check('a new loan waits as pending and cannot be released', async () => {
    loans.a = (await register(mod)).body.loan;
    assert.equal(loans.a.status, 'pending');
    const rel = await mod.post(`/loans/${loans.a.id}/release`, {});
    assert.equal(rel.status, 409);
    assert.equal(rel.body.code, 'APPROVAL_REQUIRED');
    const d = await mod.get('/dashboard/staff');
    assert.equal(d.body.cards.loans_awaiting_approval, 1);
  });
  await run.check('a Moderator can approve a loan they registered themselves (noted in the audit log)', async () => {
    const r = await mod.post(`/loans/${loans.a.id}/approve`, { note: 'Checked payslip' });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.loan.status, 'approved');
    assert.equal(r.body.loan.approved_by_username, 'mod1');
    assert.ok(r.body.loan.approved_at);
    const log = await audit('approve_loan');
    assert.equal(log.new_values.self_approved, true);
    assert.equal(log.reason, 'Checked payslip');
  });
  await run.check('an approved loan can be released; approving twice is refused', async () => {
    assert.equal((await mod.post(`/loans/${loans.a.id}/approve`, {})).status, 409);
    const rel = await mod2.post(`/loans/${loans.a.id}/release`, {});
    assert.equal(rel.status, 200, JSON.stringify(rel.body));
    assert.equal(rel.body.loan.status, 'released');
    assert.equal(rel.body.loan.approved_by_username, 'mod1');
    assert.equal((await mod.post(`/loans/${loans.a.id}/approve`, {})).status, 409);
  });
  await run.check('another person approving is recorded as not self-approved; Admins can approve too', async () => {
    loans.b = (await register(mod)).body.loan;
    const r = await mod2.post(`/loans/${loans.b.id}/approve`, {});
    assert.equal(r.status, 200);
    assert.equal((await audit('approve_loan')).new_values.self_approved, false);
    loans.c = (await register(mod)).body.loan;
    assert.equal((await admin.post(`/loans/${loans.c.id}/approve`, {})).status, 200);
  });
  await run.check('rejecting needs a reason and cancels the loan (pending or approved)', async () => {
    loans.d = (await register(mod)).body.loan;
    assert.equal((await mod.post(`/loans/${loans.d.id}/reject`, {})).status, 422);
    const r = await mod.post(`/loans/${loans.d.id}/reject`, { reason: 'Incomplete papers' });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.loan.status, 'cancelled');
    assert.equal(r.body.loan.cancel_reason, 'Incomplete papers');
    assert.equal((await audit('reject_loan')).reason, 'Incomplete papers');
    const r2 = await mod.post(`/loans/${loans.b.id}/reject`, { reason: 'Member withdrew' });
    assert.equal(r2.body.loan.status, 'cancelled');
    assert.equal((await mod.post(`/loans/${loans.a.id}/reject`, { reason: 'Too late' })).status, 409); // released
  });
  await run.check('the pending list shows loans waiting for approval', async () => {
    const pending = (await register(mod)).body.loan;
    const l = await mod.get('/loans?status=pending&limit=50');
    assert.ok(l.body.loans.some((x) => x.id === pending.id));
    assert.ok(l.body.loans.every((x) => x.status === 'pending'));
    assert.equal(typeof l.body.summary.approved, 'number');
    loans.e = pending;
  });
  await run.check('members cannot approve or reject; unknown loans are not found', async () => {
    assert.equal((await member.post(`/loans/${loans.e.id}/approve`, {})).status, 403);
    assert.equal((await member.post(`/loans/${loans.e.id}/reject`, { reason: 'x' })).status, 403);
    assert.equal((await mod.post('/loans/999999/approve', {})).status, 404);
    assert.equal((await mod.post('/loans/abc/approve', {})).status, 422);
  });
  await run.check('approving a member application also approves its loan, so it can be released', async () => {
    const app = await member.post('/loans/mine/applications', { amount: '1500', term_months: 3, purpose: 'School fees' });
    assert.equal(app.status, 201, JSON.stringify(app.body));
    const ok = await mod.post(`/loans/applications/${app.body.application.id}/approve`, { release_now: true });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    const loan = (await mod.get(`/loans/${ok.body.loanId}`)).body.loan;
    assert.equal(loan.status, 'released');
    assert.equal(loan.approved_by_username, 'mod1');
    const log = await audit('approve_loan');
    assert.equal(String(log.new_values.from_application), String(app.body.application.id));
  });
  await run.check('approved_by and approved_at are always set together (database rule)', async () => {
    await assert.rejects(db.query('UPDATE loans SET approved_at = NULL WHERE id = $1', [loans.c.id]), /loans_approval_fields_together/);
  });

  run.section('Switching off again');
  await run.check('pending loans can be released straight away again', async () => {
    await admin.put('/settings/loan', { loan_approval_required: false });
    const rel = await mod.post(`/loans/${loans.e.id}/release`, {});
    assert.equal(rel.status, 200, JSON.stringify(rel.body));
    const r = await register(mod, { release_now: true });
    assert.equal(r.status, 201);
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
