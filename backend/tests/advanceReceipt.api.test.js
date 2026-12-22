// Phase 20 API tests: one receipt per advance payment, and the upgrade of an existing database.
//   npm run test:api            (in the backend folder)
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');
const h = require('./helpers/testServer');
const { cycleYearOf } = require('../src/utils/dates');

const PASS = 'Passw0rd!x';
const run = h.createRunner();
let db;
const all = async (sql, params = []) => (await db.query(sql, params)).rows;
const one = async (sql, params) => (await all(sql, params))[0];

async function download(token, url) {
  const res = await fetch(`${h.BASE}${url}`, { headers: { Authorization: `Bearer ${token}` } });
  const buf = Buffer.from(await res.arrayBuffer());
  return { status: res.status, name: (res.headers.get('content-disposition') || '').match(/receipt-(.+)\.pdf/)?.[1], buf };
}

// Migration 016 on a database that already has an advance with one receipt per cutoff.
async function upgradeCheck() {
  const name = `${h.TEST_DB.replace(/_test$/, '')}_upgrade_test`;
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
    for (const f of files.filter((x) => x < '016')) await c.query(fs.readFileSync(path.join(dir, f), 'utf8'));
    const pay = (contribution, advance) => c.query(
      'INSERT INTO contribution_payments (contribution_id, amount, payment_date, recorded_by, advance_id) VALUES ($1, 500, CURRENT_DATE, 1, $2)',
      [contribution, advance]);
    const addAdvance = (id) => c.query(
      "INSERT INTO contribution_advances (id, member_id, cycle_year, amount, payment_date, payment_method, recorded_by) VALUES ($1, 1, 2027, 1000, CURRENT_DATE, 'cash', 1)", [id]);
    await c.query(`
      INSERT INTO users (id, username, password_hash, role) VALUES (1, 'admin', 'x', 'admin'), (2, 'm1', 'x', 'member');
      INSERT INTO members (id, user_id, member_number, first_name, last_name) VALUES (1, 2, 'M-0001', 'Old', 'Payer');
      INSERT INTO contribution_periods (id, year, month, cutoff_number, cutoff_date, due_date, opens_on)
        SELECT n, 2027, n, 1, make_date(2027, n, 15), make_date(2027, n, 15), make_date(2027, n, 1) FROM generate_series(1, 5) n;
      INSERT INTO contributions (id, member_id, contribution_period_id, number_of_heads_snapshot, head_value_snapshot, expected_amount)
        SELECT n, 1, n, 1, 500, 500 FROM generate_series(1, 5) n;`);
    await addAdvance(1);
    await pay(1, 1);
    await pay(2, 1);
    const list = async () => (await c.query('SELECT source_table, payment_id::int, sequence FROM receipts ORDER BY sequence')).rows;
    const old = await list();
    assert.equal(old.length, 2);

    await c.query(fs.readFileSync(path.join(dir, '016_advance_receipts.sql'), 'utf8'));
    assert.deepEqual(await list(), old); // nothing changed, nothing added
    await addAdvance(2);
    await pay(3, 2);
    await pay(4, 2);
    await pay(5, null);
    assert.deepEqual((await list()).slice(2), [
      { source_table: 'contribution_advances', payment_id: 2, sequence: 3 },
      { source_table: 'contribution_payments', payment_id: 5, sequence: 4 },
    ]);
    // Each payment finds exactly one receipt: its own (old) or its advance's (new).
    const { contributionReceiptOn } = require('../src/models/receiptModel');
    const { rows } = await c.query(
      `SELECT cp.id::int, rc.sequence FROM contribution_payments cp LEFT JOIN receipts rc ON ${contributionReceiptOn('rc', 'cp')} ORDER BY cp.id`);
    assert.deepEqual(rows.map((r) => r.sequence), [1, 2, 3, 3, 4]);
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
  Object.assign(process.env, { DB_NAME: h.TEST_DB, DATABASE_URL: '' });
  const receiptModel = require('../src/models/receiptModel');

  const admin = h.api(await h.loginAndActivate('admin1', 'TempPass123', PASS));
  const modToken = await h.loginAndActivate('mod1', 'TempPass123', PASS);
  const mod = h.api(modToken);
  const { today } = await one("SELECT (NOW() AT TIME ZONE 'Asia/Manila')::date::text AS today");
  const NEXT = cycleYearOf(today) + 1;
  await db.query("UPDATE system_settings SET setting_value = $1 WHERE setting_key = 'cycle_start_year'", [String(NEXT)]);
  const newMember = async (first) => (await admin.post('/members', {
    first_name: first, last_name: 'Receipt', number_of_heads: 1, username: `ar${first}`, password: 'TempPass123',
  })).body.member;
  const ana = await newMember('Ana');
  const ben = await newMember('Ben');
  const anaToken = await h.loginAndActivate('arAna', 'TempPass123', PASS);
  const benToken = await h.loginAndActivate('arBen', 'TempPass123', PASS);
  const advance = async (m, amount) => {
    const r = await mod.post(`/members/${m.id}/advance`, { amount, payment_date: today, payment_method: 'gcash', reference_number: `R-${m.id}-${amount}`, remarks: 'Paid ahead' });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    return r.body;
  };
  const voidPayment = (id, reason) => mod.post(`/contributions/payments/${id}/void`, { reason });

  run.section('One receipt per advance');
  let a;
  await run.check('an advance over 4 cutoffs uses one receipt number, for the whole amount', async () => {
    a = await advance(ana, '1700');
    assert.equal(a.allocations.length, 4);
    const rows = await all('SELECT receipt_number, source_table, payment_id, member_id, amount FROM receipts');
    assert.equal(rows.length, 1);
    assert.deepEqual(rows[0], {
      receipt_number: a.receipt_number, source_table: 'contribution_advances', payment_id: a.advance_id, member_id: ana.id, amount: '1700.00',
    });
  });
  await run.check('the receipt lists every cutoff, the amounts add up, and the last is partly paid', async () => {
    const r = await receiptModel.findForPayment('contribution', a.allocations[2].payment_id);
    assert.equal(r.kind, 'advance');
    assert.equal(r.payment.reference_number, `R-${ana.id}-1700`);
    assert.equal(r.payment.remarks, 'Paid ahead');
    assert.equal(r.payment.is_void, false);
    assert.deepEqual(r.payment.cutoffs.map((c) => [String(c.cutoff_date), c.amount, Number(c.paid_to_date) < Number(c.expected_amount)]), [
      [`${NEXT}-01-15`, '500.00', false], [`${NEXT}-01-31`, '500.00', false], [`${NEXT}-02-15`, '500.00', false],
      [a.allocations[3].cutoff_date, '200.00', true],
    ]);
  });
  await run.check('any of its cutoffs downloads the same receipt, for staff and for the member', async () => {
    for (const { payment_id: id } of a.allocations) {
      const staff = await download(modToken, `/receipts/contribution/${id}`);
      assert.deepEqual([staff.status, staff.name, staff.buf.subarray(0, 5).toString()], [200, a.receipt_number, '%PDF-']);
      assert.equal((await download(anaToken, `/receipts/mine/contribution/${id}`)).name, a.receipt_number);
    }
  });
  await run.check("another member cannot open it", async () => {
    assert.equal((await download(benToken, `/receipts/mine/contribution/${a.allocations[0].payment_id}`)).status, 404);
    assert.equal((await download(benToken, `/receipts/contribution/${a.allocations[0].payment_id}`)).status, 403);
  });
  await run.check('payment lists, transactions and the statement show that number once per cutoff', async () => {
    const member = h.api(anaToken);
    const lists = [
      (await mod.get(`/contributions/payments?member_id=${ana.id}&limit=100`)).body.payments,
      (await member.get('/contributions/mine/payments?limit=100')).body.payments,
      (await member.get('/reports/mine/transactions')).body.sections[0].rows,
    ];
    for (const rows of lists) assert.deepEqual(rows.map((p) => p.receipt_number), Array(4).fill(a.receipt_number));
    const statement = JSON.stringify((await member.get('/statements/mine?format=json')).body);
    assert.equal(statement.split(a.receipt_number).length - 1, 4);
  });
  await run.check('a normal payment afterwards gets the next number and its own receipt', async () => {
    const r = await mod.post(`/contributions/${a.allocations[3].contribution_id}/payments`, { amount: '300', payment_date: today, payment_method: 'cash' });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    const p = r.body.payments.find((x) => x.amount === '300.00');
    assert.equal(Number(p.receipt_number.slice(-6)), Number(a.receipt_number.slice(-6)) + 1);
    assert.equal((await receiptModel.findForPayment('contribution', p.id)).kind, 'contribution');
  });

  run.section('Voids');
  await run.check('one voided cutoff: marked on the receipt, the rest stays valid, the number stays', async () => {
    assert.equal((await voidPayment(a.allocations[0].payment_id, 'Wrong cutoff')).status, 200);
    const r = await receiptModel.findForPayment('contribution', a.allocations[1].payment_id);
    assert.equal(r.receipt_number, a.receipt_number);
    assert.equal(r.payment.is_void, false);
    assert.deepEqual(r.payment.cutoffs.map((c) => c.is_void), [true, false, false, false]);
    assert.equal((await download(modToken, `/receipts/contribution/${a.allocations[0].payment_id}`)).status, 200);
  });
  await run.check('all cutoffs voided: the whole receipt is void, with the last reason', async () => {
    for (const x of a.allocations.slice(1)) assert.equal((await voidPayment(x.payment_id, `Void ${x.cutoff_date}`)).status, 200);
    const r = await receiptModel.findForPayment('contribution', a.allocations[0].payment_id);
    assert.equal(r.payment.is_void, true);
    assert.equal(r.payment.void_reason, `Void ${a.allocations[3].cutoff_date}`);
    assert.equal(r.payment.voided_by_username, 'mod1');
    assert.equal((await download(anaToken, `/receipts/mine/contribution/${a.allocations[0].payment_id}`)).status, 200);
  });
  await run.check('a whole year (24 cutoffs) is one receipt, and the books still agree', async () => {
    const year = await advance(ben, '12000');
    assert.equal(year.allocations.length, 24);
    const f = await download(benToken, `/receipts/mine/contribution/${year.allocations[23].payment_id}`);
    assert.deepEqual([f.status, f.name], [200, year.receipt_number]);
    assert.equal((await one('SELECT COUNT(*)::int n FROM receipts')).n, 3);
    assert.equal((await mod.get('/reports/financial-summary')).body.meta.reconciliation, 'OK');
  });

  run.section('Migration 016 on existing data');
  await run.check('older advances keep their separate receipts; new ones get one', upgradeCheck);

  h.stopServer();
  await db.end();
  await require('../src/config/db').pool.end();
  process.exitCode = run.summary() ? 1 : 0;
}

main().catch((err) => {
  console.error(err);
  console.error(h.serverLog());
  h.stopServer();
  process.exit(1);
});
