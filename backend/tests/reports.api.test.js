// Phase 7 API tests: reports, exports, My Transactions, audit logs, and session/account hardening.
// Report numbers are checked against separate SQL. Runs with a small row limit (REPORT_MAX_ROWS=60)
// so the "too many rows" rule can be tested quickly.
//   npm run test:api            (in the backend folder)
const assert = require('assert/strict');
const ExcelJS = require('exceljs');
const h = require('./helpers/testServer');

process.env.REPORT_MAX_ROWS = '60';
process.env.EXPORT_LIMIT_PER_10_MIN = '60';
const PASS = 'Passw0rd!x';
const run = h.createRunner();
let db;
let latestModToken = null;
const modToken2 = () => latestModToken;

const one = async (sql, params = []) => (await db.query(sql, params)).rows[0];
const money = async (sql, params = []) => Number((await one(sql, params)).v || 0).toFixed(2);
const BASE = `http://localhost:${Number(process.env.TEST_PORT) || 5099}/api`;

async function download(token, url) {
  const res = await fetch(`${BASE}${url}`, { headers: { Authorization: `Bearer ${token}` } });
  const buf = Buffer.from(await res.arrayBuffer());
  return { status: res.status, type: res.headers.get('content-type'), disposition: res.headers.get('content-disposition'), buf };
}

async function main() {
  console.log(`Preparing test database "${h.TEST_DB}" ...`);
  await h.resetDatabase();
  h.seedUser('admin1', 'TempPass123', 'admin');
  h.seedUser('mod1', 'TempPass123', 'moderator');
  await h.startServer();
  db = h.testPool();

  let adminToken = await h.loginAndActivate('admin1', 'TempPass123', PASS);
  const admin = h.api(adminToken);
  const modToken = await h.loginAndActivate('mod1', 'TempPass123', PASS);
  const mod = h.api(modToken);
  const anon = h.api();
  const { today } = await one("SELECT (NOW() AT TIME ZONE 'Asia/Manila')::date AS today");
  const ago = async (expr) => (await one(`SELECT ((NOW() AT TIME ZONE 'Asia/Manila')::date - INTERVAL '${expr}')::date AS d`)).d;

  const ids = {};
  for (const [key, name, heads] of [['A', 'Ana', 2], ['B', 'Ben', 1]]) {
    const r = await admin.post('/members', {
      first_name: name, last_name: 'Report', number_of_heads: heads, username: `rep${key}`, password: 'TempPass123',
    });
    ids[key] = r.body.member.id;
  }
  const memAToken = await h.loginAndActivate('repA', 'TempPass123', PASS);
  const memA = h.api(memAToken);
  const memB = h.api(await h.loginAndActivate('repB', 'TempPass123', PASS));

  await db.query('UPDATE members SET contribution_start_date = $1', [await ago('3 months')]);
  await admin.post('/contributions/generate');
  const list = async (id) => (await mod.get(`/contributions?member_id=${id}&limit=100&sort=cutoff_date&order=asc`)).body.contributions;
  const cA = await list(ids.A);
  const cB = await list(ids.B);
  const onOrBefore = (c) => (c.cutoff_date <= today ? c.cutoff_date : today);
  await mod.post(`/contributions/${cA[0].id}/payments`, { amount: cA[0].expected_amount, payment_date: onOrBefore(cA[0]), payment_method: 'cash' });
  await mod.post(`/contributions/${cA[1].id}/payments`, { amount: '250', payment_date: onOrBefore(cA[1]), payment_method: 'gcash' });
  await mod.post(`/contributions/${cB[0].id}/payments`, { amount: cB[0].expected_amount, payment_date: today, payment_method: 'cash' }); // late
  const voidMe = await mod.post(`/contributions/${cB[1].id}/payments`, { amount: '100', payment_date: onOrBefore(cB[1]), payment_method: 'cash' });
  await mod.post(`/contributions/payments/${voidMe.body.payments[0].id}/void`, { reason: 'Typo' });

  await admin.post('/cash/entries', { direction: 'in', amount: '50000', entry_date: await ago('4 months'), reason: 'Opening balance' });
  const l1 = (await mod.post('/loans', { member_id: ids.A, principal: '10000', loan_date: await ago('3 months'), term_months: 6, release_now: true })).body.loan;
  const l2 = (await mod.post('/loans', { member_id: ids.B, principal: '3000', loan_date: today, term_months: 3, release_now: true })).body.loan;
  const l3 = (await mod.post('/loans', { member_id: ids.A, principal: '1000', loan_date: today, term_months: 1, release_now: true })).body.loan;
  await mod.post(`/loans/${l1.id}/payments`, { amount: '2000', payment_date: today, payment_method: 'cash' });
  await mod.post(`/loans/${l3.id}/payments`, { amount: '1030', payment_date: today, payment_method: 'cash' }); // fully paid
  const lpVoid = await mod.post(`/loans/${l2.id}/payments`, { amount: '500', payment_date: today, payment_method: 'cash' });
  await mod.post(`/loans/payments/${lpVoid.body.payments[0].id}/void`, { reason: 'Bounced' });
  await mod.post(`/loans/${l2.id}/adjustments`, { amount: '90', reason: 'Goodwill waiver' });
  const adjVoid = await mod.post(`/loans/${l2.id}/adjustments`, { amount: '-40', reason: 'Late fee' });
  await mod.post(`/loans/adjustments/${adjVoid.body.adjustments.find((a) => a.amount === '-40.00').id}/void`, { reason: 'Waived' });
  const l4 = (await mod.post('/loans', { member_id: ids.B, principal: '1500', loan_date: today, term_months: 3, release_now: true })).body.loan;
  await mod.post(`/loans/${l4.id}/cancel`, { reason: 'Wrong member' });

  const get = (client, key, qs = '') => client.get(`/reports/${key}${qs}`);
  const sectionOf = (r, title) => r.body.sections.find((s) => s.title.startsWith(title));

  // -------------------------------------------------------------------------------------
  run.section('Permissions and validation');
  await run.check('no token 401; member 403 on staff reports and audit logs; staff 403 on member report', async () => {
    assert.equal((await anon.get('/reports')).status, 401);
    assert.equal((await memA.get('/reports')).status, 403);
    assert.equal((await memA.get('/reports/financial-summary')).status, 403);
    assert.equal((await download(memAToken, '/reports/loans-released/export?format=pdf')).status, 403);
    assert.equal((await memA.get('/audit-logs')).status, 403);
    assert.equal((await mod.get('/reports/mine/transactions')).status, 403);
    assert.equal((await mod.get('/reports/financial-summary')).status, 200);
  });
  await run.check('report list has 16 reports in 3 groups', async () => {
    const r = await mod.get('/reports');
    assert.equal(r.body.reports.length, 16);
    assert.deepEqual([...new Set(r.body.reports.map((x) => x.group))], ['Contributions', 'Loans', 'Financial']);
  });
  await run.check('bad input: unknown report 404, from > to 400, bad date 400, bad member 400/404, member history needs a member', async () => {
    assert.equal((await mod.get('/reports/nope')).status, 404);
    assert.equal((await mod.get('/reports/loans-released?from=2026-05-01&to=2026-04-01')).status, 400);
    assert.equal((await mod.get('/reports/loans-released?from=2026-02-30')).status, 400);
    assert.equal((await mod.get('/reports/loans-released?member_id=abc')).status, 400);
    assert.equal((await mod.get('/reports/loans-released?member_id=99999')).status, 404);
    assert.equal((await mod.get('/reports/loans-member-history')).status, 400);
    assert.equal((await download(modToken, '/reports/loans-released/export?format=csv')).status, 400);
  });
  await run.check('SQL injection attempts in filters are rejected, not run', async () => {
    assert.equal((await mod.get(`/reports/loans-released?from=${encodeURIComponent("2026-01-01' OR 1=1--")}`)).status, 400);
    assert.equal((await mod.get(`/audit-logs?module=${encodeURIComponent("loans' OR '1'='1")}`)).status, 400);
    assert.equal((await mod.get('/reports/loans-released?member_id=1;DROP TABLE loans')).status, 400);
  });

  // -------------------------------------------------------------------------------------
  run.section('Contribution reports');
  await run.check('daily: payment rows and per-day totals both equal valid payments in SQL', async () => {
    const r = await get(mod, 'contributions-daily');
    const expected = await money('SELECT SUM(amount) v FROM contribution_payments WHERE NOT is_void');
    assert.equal(sectionOf(r, 'Payments').totals.amount, expected);
    assert.equal(sectionOf(r, 'Totals per day').totals.amount, expected);
    assert.equal(sectionOf(r, 'Payments').rows.length, 3); // voided one left out
  });
  await run.check('daily: member filter and date range narrow the rows', async () => {
    const r = await get(mod, 'contributions-daily', `?member_id=${ids.A}`);
    assert.ok(sectionOf(r, 'Payments').rows.every((x) => x.member_name.startsWith('Ana')));
    const r2 = await get(mod, 'contributions-daily', `?from=${today}&to=${today}`);
    assert.ok(sectionOf(r2, 'Payments').rows.every((x) => x.payment_date === today));
    assert.match(r2.body.filterText, /All members/);
  });
  await run.check('monthly summary total = valid payments', async () => {
    const r = await get(mod, 'contributions-monthly');
    assert.equal(r.body.sections[0].totals.amount, await money('SELECT SUM(amount) v FROM contribution_payments WHERE NOT is_void'));
  });
  await run.check('per member and per cutoff: expected and paid equal the contribution records', async () => {
    const pm = await get(mod, 'contributions-per-member');
    const pc = await get(mod, 'contributions-per-cutoff');
    const exp = await money('SELECT SUM(expected_amount) v FROM contributions');
    const act = await money('SELECT SUM(actual_amount) v FROM contributions');
    assert.equal(pm.body.sections[0].totals.expected, exp);
    assert.equal(pm.body.sections[0].totals.paid, act);
    assert.equal(pc.body.sections[0].totals.expected, exp);
    assert.equal(pc.body.sections[0].totals.collected, act);
    const ana = pm.body.sections[0].rows.find((x) => x.member_name.startsWith('Ana'));
    assert.equal(ana.partial_count, 1);
    assert.equal(ana.number_of_heads, 2);
  });
  await run.check('no contribution and partial lists match the statuses', async () => {
    const nc = await get(mod, 'contributions-no-contribution');
    const pa = await get(mod, 'contributions-partial');
    assert.equal(nc.body.sections[0].rows.length, Number((await one("SELECT COUNT(*) n FROM contributions WHERE status='no_contribution'")).n));
    assert.equal(pa.body.sections[0].rows.length, 1);
    assert.equal(pa.body.sections[0].rows[0].paid, '250.00');
    assert.equal(pa.body.sections[0].rows[0].short, (Number(cA[1].expected_amount) - 250).toFixed(2));
  });
  await run.check('late payments: paid after the cutoff, with days late', async () => {
    const r = await get(mod, 'contributions-late');
    const late = r.body.sections[0].rows;
    const sql = await one(`SELECT COUNT(*) n FROM contribution_payments cp JOIN contributions c ON c.id=cp.contribution_id
      JOIN contribution_periods p ON p.id=c.contribution_period_id WHERE NOT cp.is_void AND cp.payment_date > p.cutoff_date`);
    assert.equal(late.length, Number(sql.n));
    assert.ok(late.length >= 1);
    late.forEach((x) => assert.ok(x.days_late > 0));
  });
  await run.check('expected vs actual: difference = collected - expected', async () => {
    const r = await get(mod, 'contributions-expected-vs-actual');
    const t = r.body.sections[0].totals;
    assert.equal(t.difference, (Number(t.collected) - Number(t.expected)).toFixed(2));
  });

  // -------------------------------------------------------------------------------------
  run.section('Loan reports');
  await run.check('released: cancelled loan left out; total = released principal', async () => {
    const r = await get(mod, 'loans-released');
    assert.equal(r.body.sections[0].totals.principal_amount, '14000.00');
    assert.ok(!r.body.sections[0].rows.some((x) => x.loan_reference === l4.loan_reference));
  });
  await run.check('outstanding: total balance = dashboard outstanding', async () => {
    const r = await get(mod, 'loans-outstanding');
    const dash = (await mod.get('/dashboard/staff')).body.cards.outstanding_loans;
    assert.equal(r.body.sections[0].totals.balance, dash);
    assert.equal(r.body.sections[0].rows.length, 2);
  });
  await run.check('fully paid: the ₱1,000 loan, with its last payment date', async () => {
    const r = await get(mod, 'loans-fully-paid');
    assert.equal(r.body.sections[0].rows.length, 1);
    assert.equal(r.body.sections[0].rows[0].loan_reference, l3.loan_reference);
    assert.equal(r.body.sections[0].rows[0].last_payment_date, today);
  });
  await run.check('overdue: days overdue and amount past due match the instalment schedule', async () => {
    const r = await get(mod, 'loans-overdue');
    const row = r.body.sections[0].rows.find((x) => x.loan_reference === l1.loan_reference);
    assert.ok(row, 'loan 1 (released 3 months ago, ₱2,000 paid) should be overdue');
    const inst = (await db.query('SELECT due_date, amount_due AS amount FROM loan_installments WHERE loan_id=$1 ORDER BY installment_number', [l1.id])).rows;
    let credit = 2000;
    let past = 0;
    let oldest = null;
    for (const i of inst) {
      const amt = Number(i.amount);
      const remaining = Math.max(0, amt - credit);
      credit = Math.max(0, credit - amt);
      if (i.due_date < today && remaining > 0) { past += remaining; oldest = oldest || i.due_date; }
    }
    assert.equal(row.past_due, past.toFixed(2));
    assert.equal(row.oldest_due_date, oldest);
    assert.equal(row.days_overdue, Math.round((Date.parse(today) - Date.parse(oldest)) / 86400000));
  });
  await run.check('repayments: valid payments only', async () => {
    const r = await get(mod, 'loans-repayments');
    assert.equal(r.body.sections[0].totals.amount, '3030.00');
    assert.equal(r.body.sections[0].totals.amount, await money('SELECT SUM(amount) v FROM loan_payments WHERE NOT is_void'));
  });
  await run.check('member history: loans and payments; voided shown but not counted', async () => {
    const r = await get(mod, 'loans-member-history', `?member_id=${ids.B}`);
    const pays = sectionOf(r, 'Loan payments');
    assert.equal(pays.rows.length, 1);
    assert.equal(pays.rows[0].state, 'Voided');
    assert.equal(pays.totals.amount, '0.00');
    const loans = sectionOf(r, 'Loans');
    assert.equal(loans.rows.length, 2);
    assert.equal(loans.totals.principal_amount, '3000.00'); // cancelled loan left out of totals
  });
  await run.check('adjustments: waiver and charge in separate columns; voided charge shown, not totalled', async () => {
    const r = await get(mod, 'loans-adjustments');
    const s = r.body.sections[0];
    assert.equal(s.rows.length, 2);
    assert.equal(s.totals.waiver, '90.00');
    assert.equal(s.totals.charge, '0.00');
    assert.equal(s.rows.find((x) => x.charge === '40.00').state, 'Voided');
  });

  // -------------------------------------------------------------------------------------
  run.section('Financial summary');
  await run.check('all dates: closing balance = cash balance; reconciliation OK', async () => {
    const r = await get(mod, 'financial-summary');
    const cash = (await admin.get('/cash/summary')).body.balance;
    assert.equal(r.body.meta.closingBalance, cash);
    assert.equal(r.body.meta.reconciliation, 'OK');
    assert.ok(sectionOf(r, 'Reconciliation').rows.every((x) => x.result === 'OK'));
  });
  await run.check('date range: opening + money in - money out = closing; opening = ledger before the range', async () => {
    const from = await ago('1 month');
    const r = await get(mod, 'financial-summary', `?from=${from}&to=${today}`);
    const move = sectionOf(r, 'Cash movement');
    let cents = Math.round(Number(r.body.meta.openingBalance) * 100);
    move.rows.forEach((x) => {
      cents += Math.round(Number(x.money_in || 0) * 100) - Math.round(Number(x.money_out || 0) * 100);
    });
    assert.equal((cents / 100).toFixed(2), r.body.meta.closingBalance);
    assert.equal(r.body.meta.openingBalance, await money(
      "SELECT SUM(CASE WHEN direction='in' THEN amount ELSE -amount END) v FROM cash_transactions WHERE transaction_date < $1", [from]));
  });

  // -------------------------------------------------------------------------------------
  run.section('Exports (PDF and Excel)');
  const reports = (await mod.get('/reports')).body.reports;
  await run.check('every report exports a real PDF and Excel file (moderator)', async () => {
    for (const rep of reports) {
      const qs = rep.requiresMember ? `&member_id=${ids.A}` : '';
      const pdf = await download(modToken, `/reports/${rep.key}/export?format=pdf${qs}`);
      assert.equal(pdf.status, 200, `${rep.key} pdf: ${pdf.buf.toString().slice(0, 200)}`);
      assert.equal(pdf.type, 'application/pdf');
      assert.equal(pdf.buf.subarray(0, 5).toString(), '%PDF-');
      assert.match(pdf.disposition, new RegExp(`attachment; filename="lovebank-${rep.key}`));
      const xlsx = await download(modToken, `/reports/${rep.key}/export?format=xlsx${qs}`);
      assert.equal(xlsx.status, 200, `${rep.key} xlsx`);
      assert.equal(xlsx.buf.subarray(0, 2).toString(), 'PK');
    }
  });
  await run.check('Excel numbers are real numbers and match the report totals', async () => {
    const r = await get(mod, 'loans-repayments');
    const x = await download(modToken, '/reports/loans-repayments/export?format=xlsx');
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(x.buf);
    const ws = wb.worksheets[0];
    let totalRow = null;
    ws.eachRow((row) => { if (row.getCell(1).value === 'Total') totalRow = row; });
    const amountCol = r.body.sections[0].columns.findIndex((c) => c.key === 'amount') + 1;
    assert.equal(typeof totalRow.getCell(amountCol).value, 'number');
    assert.equal(totalRow.getCell(amountCol).value.toFixed(2), r.body.sections[0].totals.amount);
    assert.match(totalRow.getCell(amountCol).numFmt, /₱/);
  });
  await run.check('PDF uses the bundled font (so ₱ prints)', async () => {
    const pdf = await download(modToken, '/reports/loans-released/export?format=pdf');
    assert.match(pdf.buf.toString('latin1'), /NotoSans/);
  });
  await run.check('every export is written to the audit log', async () => {
    const n = Number((await one("SELECT COUNT(*) n FROM audit_logs WHERE action='export_report'")).n);
    assert.ok(n >= reports.length * 2 + 2, String(n));
    const last = await one("SELECT new_values FROM audit_logs WHERE action='export_report' ORDER BY id DESC LIMIT 1");
    assert.equal(last.new_values.report, 'loans-released');
  });
  await run.check('too many rows: screen shows the first rows with a warning; export refuses', async () => {
    for (let i = 0; i < 61; i += 1) {
      await admin.post('/cash/entries', { direction: 'in', amount: '1', entry_date: await ago('5 months'), reason: `Coin ${i}` });
    }
    const all = await get(mod, 'financial-summary');
    assert.equal(all.body.truncated, true);
    assert.equal(sectionOf(all, 'Ledger entries').rows.length, 60);
    const x = await download(modToken, '/reports/financial-summary/export?format=pdf');
    assert.equal(x.status, 400);
    assert.equal(JSON.parse(x.buf.toString()).code, 'TOO_MANY_ROWS');
    const narrow = await download(modToken, `/reports/financial-summary/export?format=pdf&from=${await ago('1 month')}`);
    assert.equal(narrow.status, 200);
  });

  // -------------------------------------------------------------------------------------
  run.section('My Transactions (members)');
  await run.check('member A sees only own records; member_id in the URL is ignored', async () => {
    const r = await memA.get(`/reports/mine/transactions?member_id=${ids.B}`);
    const rows = r.body.sections[0].rows;
    assert.ok(!rows.some((x) => x.details === l2.loan_reference));
    assert.equal(rows.filter((x) => x.kind === 'contribution').length, 2);
    assert.equal(rows.filter((x) => x.kind === 'loan_release').length, 2);
    assert.equal(rows.filter((x) => x.kind === 'loan_payment').length, 2);
    assert.match(r.body.filterText, /Ana/);
  });
  await run.check('member B: voided payment and cancelled loan shown with status, not counted', async () => {
    const r = await memB.get('/reports/mine/transactions');
    const s = r.body.sections[0];
    assert.ok(s.rows.some((x) => x.status === 'Voided'));
    assert.ok(s.rows.some((x) => x.status === 'Cancelled'));
    assert.equal(s.totals.received_by_you, '3000.00');
    const contrib = await money(`SELECT SUM(cp.amount) v FROM contribution_payments cp JOIN contributions c ON c.id=cp.contribution_id
      WHERE c.member_id=$1 AND NOT cp.is_void`, [ids.B]);
    assert.equal(s.totals.paid_by_you, contrib);
  });
  await run.check('member exports own transactions', async () => {
    const x = await download(memAToken, '/reports/mine/transactions/export?format=xlsx');
    assert.equal(x.status, 200);
    assert.equal(x.buf.subarray(0, 2).toString(), 'PK');
  });

  // -------------------------------------------------------------------------------------
  run.section('Audit logs');
  await run.check('list newest first, with username; filters by module, action, user, record and date', async () => {
    const r = await mod.get('/audit-logs?limit=5');
    assert.equal(r.status, 200);
    assert.ok(r.body.logs[0].created_at >= r.body.logs[1].created_at);
    const loans = await mod.get('/audit-logs?module=loans&limit=100');
    assert.ok(loans.body.logs.length > 0 && loans.body.logs.every((x) => x.module === 'loans'));
    const voids = await mod.get('/audit-logs?action=void_loan_payment');
    assert.equal(voids.body.logs.length, 1);
    assert.equal(voids.body.logs[0].username, 'mod1');
    const byRecord = await mod.get(`/audit-logs?module=loans&record_id=${l4.id}`);
    assert.ok(byRecord.body.logs.some((x) => x.action === 'cancel_loan'));
    const modId = (await one("SELECT id FROM users WHERE username='mod1'")).id;
    const byUser = await mod.get(`/audit-logs?user_id=${modId}&limit=100`);
    assert.ok(byUser.body.logs.every((x) => x.username === 'mod1'));
    const future = await mod.get('/audit-logs?from=2999-01-01');
    assert.equal(future.body.logs.length, 0);
    assert.equal((await mod.get(`/audit-logs?from=${today}&to=${today}`)).body.pagination.total,
      Number((await one('SELECT COUNT(*) n FROM audit_logs')).n));
  });
  await run.check('filter options list modules, actions and users', async () => {
    const r = await mod.get('/audit-logs/options');
    assert.ok(r.body.modules.includes('reports'));
    assert.ok(r.body.actions.some((a) => a.action === 'export_report'));
    assert.ok(r.body.users.some((u) => u.username === 'admin1'));
  });
  await run.check('no way to edit or delete an audit log (no route, and the database refuses)', async () => {
    const id = (await one('SELECT id FROM audit_logs LIMIT 1')).id;
    assert.equal((await admin.put(`/audit-logs/${id}`, {})).status, 404);
    const del = await fetch(`${BASE}/audit-logs/${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${adminToken}` } });
    assert.equal(del.status, 404);
    await assert.rejects(db.query('DELETE FROM audit_logs WHERE id=$1', [id]), /append-only/);
  });
  await run.check('no password or hash is ever stored in the audit log', async () => {
    const r = await one("SELECT COUNT(*) n FROM audit_logs WHERE COALESCE(old_values::text,'') || COALESCE(new_values::text,'') ~* '(passw0rd|TempPass123|\\$2[aby]\\$|password_hash)'");
    assert.equal(Number(r.n), 0);
  });

  // -------------------------------------------------------------------------------------
  run.section('Sessions and staff accounts');
  await run.check('logout ends the session: the old token stops working', async () => {
    const t = (await anon.post('/auth/login', { username: 'repB', password: PASS })).body.token;
    assert.equal((await h.api(t).get('/auth/me')).status, 200);
    assert.equal((await h.api(t).post('/auth/logout')).status, 200);
    const after = await h.api(t).get('/auth/me');
    assert.equal(after.status, 401);
    assert.equal(after.body.code, 'SESSION_ENDED');
  });
  await run.check('change password: old token ends, the new token returned keeps this device signed in', async () => {
    const t1 = (await anon.post('/auth/login', { username: 'repB', password: PASS })).body.token;
    const t2 = (await anon.post('/auth/login', { username: 'repB', password: PASS })).body.token; // "other device"
    const r = await h.api(t1).post('/auth/change-password', { currentPassword: PASS, newPassword: 'NewPassw0rd2' });
    assert.equal(r.status, 200);
    assert.ok(r.body.token);
    assert.equal((await h.api(t1).get('/auth/me')).status, 401);
    assert.equal((await h.api(t2).get('/auth/me')).status, 401);
    assert.equal((await h.api(r.body.token).get('/auth/me')).status, 200);
  });
  await run.check('staff resets a member password: member sessions end', async () => {
    const t = (await anon.post('/auth/login', { username: 'repB', password: 'NewPassw0rd2' })).body.token;
    assert.equal((await mod.post(`/members/${ids.B}/reset-password`, { password: 'TempPass456' })).status, 200);
    assert.equal((await h.api(t).get('/auth/me')).status, 401);
  });
  const modId = (await one("SELECT id FROM users WHERE username='mod1'")).id;
  await run.check('only Admin manages staff accounts', async () => {
    assert.equal((await mod.post(`/users/${modId}/deactivate`)).status, 403);
    assert.equal((await memA.post(`/users/${modId}/reset-password`, { password: 'Abcdefg123' })).status, 403);
  });
  await run.check('admin resets a moderator password: old token ends, must change at next login', async () => {
    assert.equal((await admin.post(`/users/${modId}/reset-password`, { password: 'short' })).status, 422);
    const r = await admin.post(`/users/${modId}/reset-password`, { password: 'TempReset123' });
    assert.equal(r.status, 200);
    assert.equal((await mod.get('/reports')).status, 401);
    const login = await anon.post('/auth/login', { username: 'mod1', password: 'TempReset123' });
    assert.equal(login.body.user.mustChangePassword, true);
    assert.equal((await h.api(login.body.token).get('/reports')).status, 403); // must change first
    const audit = await one("SELECT * FROM audit_logs WHERE action='reset_user_password' ORDER BY id DESC LIMIT 1");
    assert.equal(String(audit.record_id), String(modId));
  });
  await run.check('deactivate: sessions end and login is refused; reactivate allows login again', async () => {
    const t = await h.loginAndActivate('mod1', 'TempReset123', PASS);
    const r = await admin.post(`/users/${modId}/deactivate`);
    assert.equal(r.status, 200);
    assert.equal((await h.api(t).get('/auth/me')).status, 401);
    assert.equal((await anon.post('/auth/login', { username: 'mod1', password: PASS })).status, 403);
    assert.equal((await admin.post(`/users/${modId}/deactivate`)).status, 409);
    assert.equal((await admin.post(`/users/${modId}/activate`)).status, 200);
    assert.equal((await anon.post('/auth/login', { username: 'mod1', password: PASS })).status, 200);
  });
  await run.check('cannot act on own account or on a member login; unknown account 404', async () => {
    const me = (await admin.get('/auth/me')).body.user.id;
    assert.equal((await admin.post(`/users/${me}/deactivate`)).body.code, 'OWN_ACCOUNT');
    assert.equal((await admin.post(`/users/${me}/reset-password`, { password: 'Abcdefg123' })).body.code, 'OWN_ACCOUNT');
    const memberUser = (await one("SELECT id FROM users WHERE username='repA'")).id;
    assert.equal((await admin.post(`/users/${memberUser}/deactivate`)).body.code, 'MEMBER_ACCOUNT');
    assert.equal((await admin.post('/users/99999/deactivate')).status, 404);
  });
  await run.check('two admins deactivating each other at the same moment: exactly one succeeds (never zero admins)', async () => {
    const created = await admin.post('/users', { username: 'admin2', password: 'TempPass123', role: 'admin' });
    const a2 = h.api(await h.loginAndActivate('admin2', 'TempPass123', PASS));
    const a1Id = (await admin.get('/auth/me')).body.user.id;
    const [x, y] = await Promise.all([
      admin.post(`/users/${created.body.user.id}/deactivate`),
      a2.post(`/users/${a1Id}/deactivate`),
    ]);
    const statuses = [x.status, y.status].sort();
    assert.deepEqual(statuses, [200, 409], JSON.stringify([x.body, y.body]));
    const active = Number((await one("SELECT COUNT(*) n FROM users WHERE role='admin' AND status='active'")).n);
    assert.equal(active, 1);
  });

  // -------------------------------------------------------------------------------------
  run.section('Security review fixes');
  latestModToken = (await anon.post('/auth/login', { username: 'mod1', password: PASS })).body.token;
  await run.check('a token with algorithm "none" (no signature) is refused', async () => {
    const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const adminId = (await one("SELECT id FROM users WHERE username='admin1'")).id;
    const forged = `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: String(adminId), role: 'admin', ver: 99 })}.`;
    assert.equal((await h.api(forged).get('/reports')).status, 401);
  });
  await run.check('API responses are marked "no-store" (not cached by the browser)', async () => {
    const res = await fetch(`${BASE}/reports`, { headers: { Authorization: `Bearer ${modToken2()}` } });
    assert.equal(res.headers.get('cache-control'), 'no-store');
  });
  await run.check('a failed login with an unknown username does not store what was typed', async () => {
    await anon.post('/auth/login', { username: 'MySecretPassw0rd', password: 'x' });
    const r = await one("SELECT new_values FROM audit_logs WHERE action='login_failed' ORDER BY id DESC LIMIT 1");
    assert.deepEqual(r.new_values, { unknown_username: true });
    assert.equal(Number((await one("SELECT COUNT(*) n FROM audit_logs WHERE new_values::text LIKE '%MySecretPassw0rd%'")).n), 0);
  });
  await run.check('exports are limited per user (too many in 10 minutes -> 429)', async () => {
    let tooMany = null;
    for (let i = 0; i < 70 && !tooMany; i += 1) {
      const r = await download(memAToken, '/reports/mine/transactions/export?format=xlsx');
      if (r.status === 429) tooMany = { i, body: JSON.parse(r.buf.toString()) };
      else assert.equal(r.status, 200);
    }
    assert.ok(tooMany, 'expected a 429');
    assert.ok(tooMany.i <= 60);
    assert.equal(tooMany.body.code, 'TOO_MANY_EXPORTS');
    // other users are not affected
    assert.equal((await download(modToken2(), '/reports/loans-released/export?format=pdf')).status, 200);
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
