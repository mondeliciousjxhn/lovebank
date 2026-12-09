// Phase 11 API tests: receipt numbers, receipt PDFs, statements of account.
// Numbers and balances are checked against separate SQL on a real PostgreSQL test database.
//   npm run test:api            (in the backend folder)
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');
const ExcelJS = require('exceljs');
const h = require('./helpers/testServer');

process.env.EXPORT_LIMIT_PER_10_MIN = '200';
const PASS = 'Passw0rd!x';
const run = h.createRunner();
const BASE = `http://localhost:${Number(process.env.TEST_PORT) || 5099}/api`;
const RECEIPT_RE = /^AV-\d{4}-\d{6}$/;
let db;

const one = async (sql, params = []) => (await db.query(sql, params)).rows[0];

async function download(token, url) {
  const res = await fetch(`${BASE}${url}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  const buf = Buffer.from(await res.arrayBuffer());
  return { status: res.status, type: res.headers.get('content-type'), disposition: res.headers.get('content-disposition'), buf };
}

// ---- Migration 010 on a database that already has payments (the "old payments get numbers" rule)
async function backfillCheck() {
  const name = `${h.TEST_DB.replace(/_test$/, '')}_backfill_test`;
  const conn = (database) => ({
    host: process.env.DB_HOST || 'localhost', port: Number(process.env.DB_PORT) || 5432,
    user: process.env.DB_USER, password: process.env.DB_PASSWORD, database,
  });
  const admin = new Client(conn('postgres'));
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  await admin.query(`CREATE DATABASE ${name}`);
  const c = new Client(conn(name));
  await c.connect();
  try {
    const dir = path.join(__dirname, '..', 'src', 'migrations');
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
    for (const f of files.filter((x) => x < '010')) await c.query(fs.readFileSync(path.join(dir, f), 'utf8'));
    // Old data: 2 contribution payments and 1 loan payment, recorded at different times.
    await c.query(`
      INSERT INTO users (id, username, password_hash, role) VALUES (1, 'admin', 'x', 'admin'), (2, 'm1', 'x', 'member');
      INSERT INTO members (id, user_id, member_number, first_name, last_name, contribution_start_date)
        VALUES (1, 2, 'M-0001', 'Old', 'Payer', '2025-01-01');
      INSERT INTO contribution_periods (id, year, month, cutoff_number, cutoff_date) VALUES (1, 2025, 12, 2, '2025-12-31'), (2, 2026, 1, 1, '2026-01-15');
      INSERT INTO contributions (id, member_id, contribution_period_id, number_of_heads_snapshot, head_value_snapshot, expected_amount)
        VALUES (1, 1, 1, 1, 500, 500), (2, 1, 2, 1, 500, 500);
      INSERT INTO contribution_payments (contribution_id, amount, payment_date, recorded_by, created_at) VALUES
        (1, 500, '2025-12-20', 1, '2025-12-20 10:00+08'),
        (2, 200, '2026-01-10', 1, '2026-01-10 09:00+08');
      INSERT INTO loans (id, member_id, loan_reference, principal_amount, total_payable, loan_date, registered_by)
        VALUES (1, 1, 'LN-1', 1000, 1000, '2025-12-01', 1);
      INSERT INTO loan_payments (loan_id, amount, payment_date, recorded_by, created_at) VALUES
        (1, 100, '2025-12-31', 1, '2025-12-31 23:30+08'),
        (1, 100, '2026-01-01', 1, '2026-01-01 00:30+08');`);
    await c.query(fs.readFileSync(path.join(dir, '010_receipts.sql'), 'utf8'));
    const { rows } = await c.query('SELECT receipt_number, source_table, amount FROM receipts ORDER BY receipt_year, sequence');
    assert.deepEqual(rows.map((r) => r.receipt_number), [
      'AV-2025-000001', 'AV-2025-000002', 'AV-2026-000001', 'AV-2026-000002',
    ]);
    // 23:30 on 31 Dec (Philippine time) is still 2025; 00:30 on 1 Jan is 2026.
    assert.deepEqual(rows.map((r) => r.source_table), ['contribution_payments', 'loan_payments', 'loan_payments', 'contribution_payments']);
    const counters = await c.query('SELECT receipt_year, last_number FROM receipt_counters ORDER BY 1');
    assert.deepEqual(counters.rows.map((r) => [r.receipt_year, r.last_number]), [[2025, 2], [2026, 2]]);
  } finally {
    await c.end();
    await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
    await admin.end();
  }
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
  const modToken = await h.loginAndActivate('mod1', 'TempPass123', PASS);
  const mod = h.api(modToken);
  const { today } = await one("SELECT (NOW() AT TIME ZONE 'Asia/Manila')::date AS today");
  const year = today.slice(0, 4);
  const ago = async (expr) => (await one(`SELECT ((NOW() AT TIME ZONE 'Asia/Manila')::date - INTERVAL '${expr}')::date AS d`)).d;

  const ids = {};
  for (const [key, name] of [['A', 'Ana'], ['B', 'Ben']]) {
    const r = await admin.post('/members', {
      first_name: name, last_name: 'Receipt', number_of_heads: 1, username: `rcp${key}`, password: 'TempPass123',
    });
    ids[key] = r.body.member.id;
  }
  const memAToken = await h.loginAndActivate('rcpA', 'TempPass123', PASS);
  const memA = h.api(memAToken);
  const memBToken = await h.loginAndActivate('rcpB', 'TempPass123', PASS);

  await db.query('UPDATE members SET contribution_start_date = $1', [await ago('4 months')]);
  await admin.post('/contributions/generate');
  const list = async (id) => (await mod.get(`/contributions?member_id=${id}&limit=100&sort=cutoff_date&order=asc`)).body.contributions;
  const cA = await list(ids.A);
  const cB = await list(ids.B);
  const onOrBefore = (c) => (c.cutoff_date <= today ? c.cutoff_date : today);
  await admin.post('/cash/entries', { direction: 'in', amount: '50000', entry_date: await ago('5 months'), reason: 'Opening balance' });

  const pay = {};

  run.section('Receipt numbers');
  await run.check('a contribution payment gets receipt AV-<year>-000001 straight away', async () => {
    const r = await mod.post(`/contributions/${cA[0].id}/payments`, { amount: '500', payment_date: onOrBefore(cA[0]), payment_method: 'cash' });
    assert.ok(r.status === 201 || r.status === 200, JSON.stringify(r.body));
    pay.c1 = r.body.payments[0];
    assert.equal(pay.c1.receipt_number, `AV-${year}-000001`);
  });
  await run.check('loan payments share the same series (next number)', async () => {
    const l = (await mod.post('/loans', { member_id: ids.A, principal: '10000', loan_date: await ago('3 months'), term_months: 6, release_now: true })).body.loan;
    pay.loanA = l;
    const r = await mod.post(`/loans/${l.id}/payments`, { amount: '2000', payment_date: await ago('1 month'), payment_method: 'gcash', reference_number: 'G-1' });
    assert.ok(r.status === 201 || r.status === 200, JSON.stringify(r.body));
    pay.l1 = r.body.payments.find((p) => p.amount === '2000.00');
    assert.equal(pay.l1.receipt_number, `AV-${year}-000002`);
  });
  await run.check('payments recorded at the same moment get different, consecutive numbers', async () => {
    const lB = (await mod.post('/loans', { member_id: ids.B, principal: '3000', loan_date: today, term_months: 3, release_now: true })).body.loan;
    pay.loanB = lB;
    const calls = [
      ...cA.slice(1, 6).map((c) => mod.post(`/contributions/${c.id}/payments`, { amount: '100', payment_date: onOrBefore(c), payment_method: 'cash' })),
      ...cB.slice(0, 4).map((c) => mod.post(`/contributions/${c.id}/payments`, { amount: '100', payment_date: onOrBefore(c), payment_method: 'cash' })),
      mod.post(`/loans/${lB.id}/payments`, { amount: '300', payment_date: today, payment_method: 'cash' }),
    ];
    const results = await Promise.all(calls);
    results.forEach((r) => assert.equal(r.status, 201, JSON.stringify(r.body)));
    const { rows } = await db.query('SELECT sequence FROM receipts WHERE receipt_year = $1 ORDER BY sequence', [Number(year)]);
    assert.deepEqual(rows.map((r) => r.sequence), Array.from({ length: 12 }, (_, i) => i + 1));
  });
  await run.check('every payment has exactly one receipt, and the member and amount match', async () => {
    const r = await one(`
      SELECT (SELECT COUNT(*) FROM contribution_payments) + (SELECT COUNT(*) FROM loan_payments) AS payments,
             (SELECT COUNT(*) FROM receipts) AS receipts,
             (SELECT COUNT(*) FROM receipts r JOIN contribution_payments cp ON r.source_table = 'contribution_payments' AND cp.id = r.payment_id
                JOIN contributions c ON c.id = cp.contribution_id WHERE c.member_id = r.member_id AND cp.amount = r.amount)
           + (SELECT COUNT(*) FROM receipts r JOIN loan_payments lp ON r.source_table = 'loan_payments' AND lp.id = r.payment_id
                JOIN loans l ON l.id = lp.loan_id WHERE l.member_id = r.member_id AND lp.amount = r.amount) AS matching`);
    assert.equal(r.payments, r.receipts);
    assert.equal(r.matching, r.receipts);
  });
  await run.check('a payment that is rolled back does not use up a number', async () => {
    const client = await db.connect();
    try {
      await client.query('BEGIN');
      await client.query('INSERT INTO contribution_payments (contribution_id, amount, payment_date, recorded_by) VALUES ($1, 1, $2, 1)', [cB[5].id, today]);
      await client.query('ROLLBACK');
    } finally { client.release(); }
    const r = await mod.post(`/contributions/${cB[5].id}/payments`, { amount: '50', payment_date: onOrBefore(cB[5]), payment_method: 'cash' });
    assert.equal(r.body.payments[0].receipt_number, `AV-${year}-000013`);
  });
  await run.check('receipts cannot be changed or deleted', async () => {
    await assert.rejects(db.query("UPDATE receipts SET amount = 1 WHERE receipt_number = $1", [`AV-${year}-000001`]), /cannot be changed/);
    await assert.rejects(db.query('DELETE FROM receipts'), /cannot be changed/);
  });
  await run.check('voiding a payment keeps its receipt number; the next payment does not reuse it', async () => {
    const v = await mod.post(`/contributions/payments/${pay.c1.id}/void`, { reason: 'Wrong amount' });
    assert.equal(v.status, 200);
    const voided = v.body.payments.find((p) => p.id === pay.c1.id);
    assert.equal(voided.is_void, true);
    assert.equal(voided.receipt_number, `AV-${year}-000001`);
    const r = await mod.post(`/contributions/${cA[0].id}/payments`, { amount: '500', payment_date: onOrBefore(cA[0]), payment_method: 'cash' });
    pay.c1b = r.body.payments.find((p) => !p.is_void);
    assert.equal(pay.c1b.receipt_number, `AV-${year}-000014`);
  });
  await run.check('payment lists (staff and member) show receipt numbers', async () => {
    const staffList = await mod.get('/contributions/payments?limit=100');
    assert.ok(staffList.body.payments.every((p) => RECEIPT_RE.test(p.receipt_number)));
    const loanList = await mod.get('/loans/payments?limit=100');
    assert.ok(loanList.body.payments.every((p) => RECEIPT_RE.test(p.receipt_number)));
    const mine = await memA.get('/contributions/mine/payments?limit=100');
    assert.ok(mine.body.payments.length > 0 && mine.body.payments.every((p) => RECEIPT_RE.test(p.receipt_number)));
    const myLoans = await memA.get('/loans/mine/payments?limit=100');
    assert.ok(myLoans.body.payments.every((p) => RECEIPT_RE.test(p.receipt_number)));
    const tx = await memA.get('/reports/mine/transactions');
    const rows = tx.body.sections[0].rows;
    assert.ok(rows.filter((x) => x.kind !== 'loan_release').every((x) => RECEIPT_RE.test(x.receipt_number) && x.payment_id));
    assert.ok(tx.body.sections[0].columns.some((c) => c.key === 'receipt_number'));
  });

  run.section('Receipt PDFs');
  const auditCount = async () => Number((await one("SELECT COUNT(*) AS n FROM audit_logs WHERE action = 'print_receipt'")).n);
  await run.check('staff download any receipt as a PDF named after its number', async () => {
    for (const [client, token] of [['admin', adminToken], ['mod', modToken]]) {
      const f = await download(token, `/receipts/loan/${pay.l1.id}`);
      assert.equal(f.status, 200, client);
      assert.equal(f.type, 'application/pdf');
      assert.equal(f.buf.subarray(0, 5).toString(), '%PDF-');
      assert.match(f.disposition, new RegExp(`receipt-AV-${year}-000002\\.pdf`));
    }
  });
  await run.check('the website (another address) may read the file name of a download', async () => {
    const origin = (process.env.FRONTEND_URL || 'http://localhost:5173').split(',')[0].trim();
    const res = await fetch(`${BASE}/receipts/loan/${pay.l1.id}`, { headers: { Authorization: `Bearer ${modToken}`, Origin: origin } });
    assert.equal(res.headers.get('access-control-allow-origin'), origin);
    assert.match(res.headers.get('access-control-expose-headers') || '', /Content-Disposition/i);
    await res.arrayBuffer();
  });
  await run.check('a voided payment still prints (with VOID) and every print is audited', async () => {
    const before = await auditCount();
    const f = await download(modToken, `/receipts/contribution/${pay.c1.id}`);
    assert.equal(f.status, 200);
    assert.ok(f.buf.length > 2000);
    const again = await download(modToken, `/receipts/contribution/${pay.c1.id}`);
    assert.equal(again.status, 200);
    assert.equal(await auditCount(), before + 2);
    const log = await one("SELECT new_values FROM audit_logs WHERE action = 'print_receipt' ORDER BY id DESC LIMIT 1");
    assert.equal(log.new_values.receipt_number, `AV-${year}-000001`);
  });
  await run.check('a member downloads their own receipt', async () => {
    const f = await download(memAToken, `/receipts/mine/contribution/${pay.c1b.id}`);
    assert.equal(f.status, 200);
    assert.equal(f.type, 'application/pdf');
    const l = await download(memAToken, `/receipts/mine/loan/${pay.l1.id}`);
    assert.equal(l.status, 200);
  });
  await run.check("a member cannot open another member's receipt (not found)", async () => {
    const f = await download(memBToken, `/receipts/mine/contribution/${pay.c1b.id}`);
    assert.equal(f.status, 404);
    const l = await download(memBToken, `/receipts/mine/loan/${pay.l1.id}`);
    assert.equal(l.status, 404);
  });
  await run.check('members cannot use the staff route; staff cannot use the member route; no login = 401', async () => {
    assert.equal((await download(memAToken, `/receipts/contribution/${pay.c1b.id}`)).status, 403);
    assert.equal((await download(modToken, `/receipts/mine/contribution/${pay.c1b.id}`)).status, 403);
    assert.equal((await download(null, `/receipts/contribution/${pay.c1b.id}`)).status, 401);
  });
  await run.check('bad receipt addresses are "not found"', async () => {
    assert.equal((await download(modToken, `/receipts/savings/${pay.c1b.id}`)).status, 404);
    assert.equal((await download(modToken, '/receipts/loan/abc')).status, 404);
    assert.equal((await download(modToken, '/receipts/loan/999999')).status, 404);
    // a contribution payment id asked for as a loan receipt
    const wrongKind = await download(modToken, `/receipts/loan/${pay.c1b.id}`);
    assert.ok([200, 404].includes(wrongKind.status));
  });

  run.section('Statements of account');
  // Extra loan activity: an adjustment and a voided adjustment on Ben's loan.
  await mod.post(`/loans/${pay.loanB.id}/adjustments`, { amount: '90', reason: 'Goodwill waiver' });
  const adj = await mod.post(`/loans/${pay.loanB.id}/adjustments`, { amount: '-40', reason: 'Late fee' });
  await mod.post(`/loans/adjustments/${adj.body.adjustments.find((a) => a.amount === '-40.00').id}/void`, { reason: 'Waived' });
  const lpVoid = await mod.post(`/loans/${pay.loanB.id}/payments`, { amount: '100', payment_date: today, payment_method: 'cash' });
  await mod.post(`/loans/payments/${lpVoid.body.payments.find((p) => p.amount === '100.00').id}/void`, { reason: 'Bounced' });

  const sqlBalance = async (memberId) => (await one(`
    SELECT COALESCE(SUM(l.total_payable
      - (SELECT COALESCE(SUM(amount), 0) FROM loan_payments WHERE loan_id = l.id AND is_void = FALSE)
      - (SELECT COALESCE(SUM(amount), 0) FROM loan_adjustments WHERE loan_id = l.id AND is_void = FALSE)), 0)::numeric(14,2) AS v
      FROM loans l WHERE l.member_id = $1 AND l.release_date IS NOT NULL AND l.status <> 'cancelled'`, [memberId])).v;

  const yearStart = `${year}-01-01`;
  const from = (await ago('4 months')) < yearStart ? await ago('4 months') : yearStart;
  await run.check('statement totals match the database (contributions paid, loan balance)', async () => {
    for (const key of ['A', 'B']) {
      const s = await mod.get(`/statements/members/${ids[key]}?format=json&from=${from}&to=${today}`);
      assert.equal(s.status, 200, JSON.stringify(s.body));
      const paid = (await one(`SELECT COALESCE(SUM(cp.amount), 0)::numeric(14,2) AS v FROM contribution_payments cp
        JOIN contributions c ON c.id = cp.contribution_id WHERE c.member_id = $1 AND cp.is_void = FALSE
        AND cp.payment_date BETWEEN $2 AND $3`, [ids[key], from, today])).v;
      assert.equal(s.body.totals.contributions_paid, paid, `paid ${key}`);
      assert.equal(s.body.totals.loan_balance, await sqlBalance(ids[key]), `balance ${key}`);
      assert.equal(s.body.brand, 'Amity Velora');
    }
  });
  await run.check("the statement's closing loan balance equals the balance on the loan page", async () => {
    const s = await mod.get(`/statements/members/${ids.B}?format=json&from=${from}`);
    const loanSection = s.body.sections.find((x) => x.title === `Loan ${pay.loanB.loan_reference}`);
    const detail = await mod.get(`/loans/${pay.loanB.id}`);
    const remaining = detail.body.schedule.installments.reduce((a, i) => a + Math.round(Number(i.remaining) * 100), 0);
    assert.equal(Math.round(Number(loanSection.totals.balance) * 100), remaining);
    // voided items are listed but not counted
    assert.ok(loanSection.rows.some((r) => /(voided)/.test(r.description) && r.credit === null && r.debit === null));
  });
  await run.check('a period starting after the release opens with the right balance', async () => {
    const s = await mod.get(`/statements/members/${ids.A}?format=json&from=${await ago('2 weeks')}&to=${today}`);
    const loanSection = s.body.sections.find((x) => x.title === `Loan ${pay.loanA.loan_reference}`);
    assert.equal(loanSection.rows[0].description, 'Opening balance');
    const expected = (Math.round(Number(pay.loanA.total_payable) * 100) - 200000) / 100;
    assert.equal(Number(loanSection.rows[0].balance), expected);
  });
  await run.check("a member's own statement equals the staff copy; members cannot ask for others", async () => {
    const mine = await memA.get(`/statements/mine?format=json&from=${from}`);
    const staff = await mod.get(`/statements/members/${ids.A}?format=json&from=${from}`);
    assert.equal(mine.status, 200);
    assert.deepEqual(mine.body.sections, staff.body.sections);
    assert.equal((await memA.get(`/statements/members/${ids.B}?format=json`)).status, 403);
    assert.equal((await mod.get('/statements/mine?format=json')).status, 403);
  });
  await run.check('bad dates are refused; a future end date is cut back to today', async () => {
    assert.equal((await mod.get(`/statements/members/${ids.A}?format=json&from=2026-13-01`)).status, 400);
    assert.equal((await mod.get(`/statements/members/${ids.A}?format=json&from=${today}&to=${await ago('1 day')}`)).status, 400);
    assert.equal((await mod.get(`/statements/members/${ids.A}?format=csv`)).status, 400);
    assert.equal((await mod.get('/statements/members/999999?format=json')).status, 404);
    const s = await mod.get(`/statements/members/${ids.A}?format=json&to=2999-01-01`);
    assert.equal(s.body.filters.to, today);
  });
  await run.check('PDF and Excel statements download, are audited, and say Amity Velora', async () => {
    const pdf = await download(modToken, `/statements/members/${ids.B}?format=pdf&from=${from}`);
    assert.equal(pdf.status, 200);
    assert.equal(pdf.buf.subarray(0, 5).toString(), '%PDF-');
    if (process.env.SAMPLE_DIR) fs.writeFileSync(path.join(process.env.SAMPLE_DIR, 'statement.pdf'), pdf.buf); // for a visual check
    const x = await download(memAToken, `/statements/mine?format=xlsx&from=${from}`);
    assert.equal(x.status, 200);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(x.buf);
    assert.ok(wb.getWorksheet('Summary'));
    assert.match(String(wb.getWorksheet('Summary').getCell('A1').value), /^Amity Velora - Statement of account/);
    const n = Number((await one("SELECT COUNT(*) AS n FROM audit_logs WHERE action = 'export_statement'")).n);
    assert.equal(n, 2);
  });
  await run.check('existing report exports still say LoveBank', async () => {
    const x = await download(modToken, '/reports/contributions-daily/export?format=xlsx');
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(x.buf);
    assert.match(String(wb.worksheets[0].getCell('A1').value), /^LoveBank - /);
  });

  run.section('Migration 010 on existing data');
  await run.check('payments recorded before Phase 11 get numbers in order, per Philippine-time year', backfillCheck);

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
