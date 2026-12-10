// Phase 13.1 test: backup + restore keep receipts (same numbers), closed cycles and payouts.
//   npm run test:api            (in the backend folder)
const assert = require('assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { Client } = require('pg');
const h = require('./helpers/testServer');

const PASS = 'Passw0rd!x';
const RESTORE_DB = `${h.TEST_DB.replace(/_test$/, '')}_restore_test`;
const run = h.createRunner();
let db;
const one = async (sql, params = []) => (await db.query(sql, params)).rows[0];
const conn = (database) => ({
  host: process.env.DB_HOST || 'localhost', port: Number(process.env.DB_PORT) || 5432,
  user: process.env.DB_USER, password: process.env.DB_PASSWORD, database,
});
const script = (name, dbName, args = []) => execFileSync(process.execPath, [`scripts/${name}.js`, ...args], {
  cwd: path.join(__dirname, '..'),
  env: { ...process.env, DB_NAME: dbName, DATABASE_URL: '', INIT_CWD: '' },
  stdio: 'pipe',
}).toString();

async function main() {
  console.log(`Preparing test database "${h.TEST_DB}" ...`);
  await h.resetDatabase();
  h.seedUser('admin1', 'TempPass123', 'admin');
  await h.startServer();
  db = h.testPool();
  const admin = h.api(await h.loginAndActivate('admin1', 'TempPass123', PASS));
  const { today } = await one("SELECT (NOW() AT TIME ZONE 'Asia/Manila')::date AS today");

  const m = (await admin.post('/members', { first_name: 'Bea', last_name: 'Backup', number_of_heads: 1, username: 'bk1', password: 'TempPass123' })).body.member;
  await admin.post('/cash/entries', { direction: 'in', amount: '10000', entry_date: today, reason: 'Opening' });
  const c = await one('SELECT id FROM contributions WHERE member_id = $1 ORDER BY id LIMIT 1', [m.id]);
  // Contribution, loan, contribution: receipts interleave between the two payment types.
  assert.equal((await admin.post(`/contributions/${c.id}/payments`, { amount: '100', payment_date: today, payment_method: 'cash' })).status, 201);
  const loan = (await admin.post('/loans', { member_id: m.id, principal: '1000', loan_date: today, term_months: 2, release_now: true })).body.loan;
  assert.equal((await admin.post(`/loans/${loan.id}/payments`, { amount: '50', payment_date: today, payment_method: 'cash' })).status, 201);
  assert.equal((await admin.post(`/contributions/${c.id}/payments`, { amount: '100', payment_date: today, payment_method: 'gcash' })).status, 201);
  const adminId = (await one("SELECT id FROM users WHERE username = 'admin1'")).id;
  await db.query(`INSERT INTO cycles (cycle_year, start_date, end_date, total_contributions, total_interest, total_heads,
                    dividend_per_head, total_deductions, total_net_payout, closed_by)
                  VALUES (2001, '2001-01-01', '2001-12-15', 200, 0, 1, 200, 0, 200, $1)`, [adminId]);
  await db.query("INSERT INTO payout_voucher_counters VALUES (2001, 1)");
  await db.query(`INSERT INTO cycle_payouts (cycle_year, member_id, voucher_number, number_of_heads, contributed, interest_share,
                    loan_balance, loan_deduction, net_payout, created_by)
                  VALUES (2001, $1, 'PV-2001-000001', 1, 200, 0, 0, 0, 200, $2)`, [m.id, adminId]);
  h.stopServer();

  const receipts = (await db.query('SELECT source_table, payment_id, receipt_number FROM receipts ORDER BY id')).rows;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lovebank-bk-'));

  run.section('Backup and restore');
  let folder;
  await run.check('the backup includes receipts, closed cycles and payouts', async () => {
    script('backup', h.TEST_DB, [dir]);
    folder = path.join(dir, fs.readdirSync(dir)[0]);
    const manifest = JSON.parse(fs.readFileSync(path.join(folder, 'manifest.json'), 'utf8'));
    assert.equal(manifest.counts.receipts, 3);
    assert.equal(manifest.counts.receipt_counters, 1);
    assert.equal(manifest.counts.cycles, 1);
    assert.equal(manifest.counts.cycle_payouts, 1);
    assert.equal(manifest.counts.payout_voucher_counters, 1);
  });
  await run.check('restored receipts keep their original numbers; nothing extra is issued', async () => {
    const admin2 = new Client(conn('postgres'));
    await admin2.connect();
    await admin2.query(`DROP DATABASE IF EXISTS ${RESTORE_DB} WITH (FORCE)`);
    await admin2.query(`CREATE DATABASE ${RESTORE_DB}`);
    await admin2.end();
    script('../src/utils/migrate', RESTORE_DB);
    script('restore', RESTORE_DB, [folder]);
    const r = new Client(conn(RESTORE_DB));
    await r.connect();
    try {
      const restored = (await r.query('SELECT source_table, payment_id, receipt_number FROM receipts ORDER BY id')).rows;
      assert.deepEqual(restored, receipts);
      assert.equal((await r.query('SELECT COUNT(*)::int n FROM cycle_payouts')).rows[0].n, 1);
      assert.equal((await r.query('SELECT cycle_year FROM cycles')).rows[0].cycle_year, 2001);
      // The receipt triggers are back on: a new payment gets the next number.
      const last = (await r.query('SELECT MAX(sequence) s FROM receipts')).rows[0].s;
      const cid = (await r.query('SELECT id FROM contributions ORDER BY id LIMIT 1')).rows[0].id;
      const uid = (await r.query('SELECT id FROM users LIMIT 1')).rows[0].id;
      const p = (await r.query(
        `INSERT INTO contribution_payments (contribution_id, amount, payment_date, recorded_by) VALUES ($1, 1, CURRENT_DATE, $2) RETURNING id`,
        [cid, uid])).rows[0].id;
      const rc = (await r.query("SELECT sequence FROM receipts WHERE source_table = 'contribution_payments' AND payment_id = $1", [p])).rows[0];
      assert.equal(rc.sequence, last + 1);
    } finally {
      await r.end();
    }
  });

  await run.check('an older backup (without the receipt and year-end tables) still restores; receipts are issued', async () => {
    const manifestFile = path.join(folder, 'manifest.json');
    const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
    for (const t of ['receipt_counters', 'receipts', 'cycles', 'payout_voucher_counters', 'cycle_payouts']) {
      delete manifest.counts[t];
      fs.rmSync(path.join(folder, `${t}.jsonl.gz`));
    }
    fs.writeFileSync(manifestFile, JSON.stringify(manifest));
    const admin2 = new Client(conn('postgres'));
    await admin2.connect();
    await admin2.query(`DROP DATABASE IF EXISTS ${RESTORE_DB} WITH (FORCE)`);
    await admin2.query(`CREATE DATABASE ${RESTORE_DB}`);
    await admin2.end();
    script('../src/utils/migrate', RESTORE_DB);
    script('restore', RESTORE_DB, [folder]);
    const r = new Client(conn(RESTORE_DB));
    await r.connect();
    try {
      assert.equal((await r.query('SELECT COUNT(*)::int n FROM receipts')).rows[0].n, 3);
    } finally {
      await r.end();
    }
  });

  const cleanup = new Client(conn('postgres'));
  await cleanup.connect();
  await cleanup.query(`DROP DATABASE IF EXISTS ${RESTORE_DB} WITH (FORCE)`);
  await cleanup.end();
  fs.rmSync(dir, { recursive: true, force: true });
  await db.end();
  process.exitCode = run.summary() ? 1 : 0;
}

main().catch((err) => {
  console.error(err.stderr ? err.stderr.toString() : err);
  h.stopServer();
  process.exit(1);
});
