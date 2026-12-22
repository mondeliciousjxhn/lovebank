// Phase 13.1 test: backup + restore keep receipts (same numbers), closed cycles and payouts.
// Phase 17: the same backup as a ZIP from Administration > Backups.
//   npm run test:api            (in the backend folder)
const assert = require('assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { Client } = require('pg');
const JSZip = require('jszip'); // installed with exceljs
const TABLES = require('../scripts/backupTables');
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
  h.seedUser('mod1', 'TempPass123', 'moderator');
  await h.startServer();
  db = h.testPool();
  const adminToken = await h.loginAndActivate('admin1', 'TempPass123', PASS);
  const admin = h.api(adminToken);
  const { today } = await one("SELECT (NOW() AT TIME ZONE 'Asia/Manila')::date AS today");

  const m = (await admin.post('/members', { first_name: 'Bea', last_name: 'Backup', number_of_heads: 1, username: 'bk1', password: 'TempPass123' })).body.member;
  await admin.post('/cash/entries', { direction: 'in', amount: '10000', entry_date: today, reason: 'Opening' });
  const c = await one('SELECT id FROM contributions WHERE member_id = $1 ORDER BY id LIMIT 1', [m.id]);
  // Contribution, loan, contribution: receipts interleave between the two payment types.
  assert.equal((await admin.post(`/contributions/${c.id}/payments`, { amount: '100', payment_date: today, payment_method: 'cash' })).status, 201);
  const loan = (await admin.post('/loans', { member_id: m.id, principal: '1000', loan_date: today, term_months: 2, release_now: true })).body.loan;
  assert.equal((await admin.post(`/loans/${loan.id}/payments`, { amount: '50', payment_date: today, payment_method: 'cash' })).status, 201);
  assert.equal((await admin.post(`/contributions/${c.id}/payments`, { amount: '100', payment_date: today, payment_method: 'gcash' })).status, 201);
  // Phase 23: a Pay by QR card, with its image.
  assert.equal((await admin.post('/payment-accounts', {
    method: 'gcash', account_name: 'Bea', account_number: '0900', for_contribution: true, for_loan: false, is_active: true, password: PASS,
    image: Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.from(Array.from({ length: 256 }, (_, i) => i))]).toString('base64'),
  })).status, 201);
  // Phase 20: an advance over several cutoffs has one receipt.
  assert.equal((await admin.post(`/members/${m.id}/advance`, { amount: '1000', payment_date: today, payment_method: 'cash' })).status, 201);
  const adminId = (await one("SELECT id FROM users WHERE username = 'admin1'")).id;
  await db.query(`INSERT INTO cycles (cycle_year, start_date, end_date, total_contributions, total_interest, total_heads,
                    dividend_per_head, total_deductions, total_net_payout, closed_by)
                  VALUES (2001, '2001-01-01', '2001-12-15', 200, 0, 1, 200, 0, 200, $1)`, [adminId]);
  await db.query("INSERT INTO payout_voucher_counters VALUES (2001, 1)");
  await db.query(`INSERT INTO cycle_payouts (cycle_year, member_id, voucher_number, number_of_heads, contributed, interest_share,
                    loan_balance, loan_deduction, net_payout, created_by)
                  VALUES (2001, $1, 'PV-2001-000001', 1, 200, 0, 0, 0, 200, $2)`, [m.id, adminId]);

  const resetRestoreDb = async () => {
    const c0 = new Client(conn('postgres'));
    await c0.connect();
    await c0.query(`DROP DATABASE IF EXISTS ${RESTORE_DB} WITH (FORCE)`);
    await c0.query(`CREATE DATABASE ${RESTORE_DB}`);
    await c0.end();
    script('../src/utils/migrate', RESTORE_DB);
  };
  const askBackup = (token, password) => fetch(`${h.BASE}/system/backup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ password }),
  });

  run.section('Backup from the website (Phase 17)');
  await run.check('only an Admin can see the page or download; a member, a Moderator and a visitor are refused', async () => {
    const modToken = await h.loginAndActivate('mod1', 'TempPass123', PASS);
    const memberToken = await h.loginAndActivate('bk1', 'TempPass123', PASS);
    for (const [token, status] of [[modToken, 403], [memberToken, 403], [null, 401]]) {
      assert.equal((await askBackup(token, PASS)).status, status);
      assert.equal((await h.api(token).get('/system/backup')).status, status);
    }
  });
  await run.check('a wrong or missing password gives no file, no log entry, and does not sign the Admin out', async () => {
    const wrong = await askBackup(adminToken, 'WrongPass1');
    assert.equal(wrong.status, 400);
    assert.equal((await wrong.json()).code, 'WRONG_PASSWORD');
    assert.equal((await askBackup(adminToken, '')).status, 422);
    const last = await admin.get('/system/backup');
    assert.equal(last.status, 200);
    assert.equal(last.body.last, null);
  });
  await run.check('the ZIP restores into an empty database with every row of every table the same', async () => {
    const res = await askBackup(adminToken, PASS);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'application/zip');
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.match(res.headers.get('content-disposition'), /filename="amity-velora-backup-\d{4}-\d\d-\d\d-\d\d-\d\d\.zip"/);
    const zip = await JSZip.loadAsync(Buffer.from(await res.arrayBuffer()));
    assert.deepEqual(Object.keys(zip.files).sort(), [...TABLES.map((t) => `${t}.jsonl.gz`), 'manifest.json'].sort());
    const zipDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lovebank-zip-'));
    for (const name of Object.keys(zip.files)) fs.writeFileSync(path.join(zipDir, name), await zip.files[name].async('nodebuffer'));
    await resetRestoreDb();
    script('restore', RESTORE_DB, [zipDir]);
    const r = new Client(conn(RESTORE_DB));
    await r.connect();
    try {
      for (const t of TABLES) {
        // The download is written to the audit log after the snapshot was taken.
        const sql = `SELECT row_to_json(t)::text j FROM ${t} t ${t === 'audit_logs' ? "WHERE action <> 'download_backup'" : ''} ORDER BY ${TABLES.keyOf(t)}`;
        assert.deepEqual((await r.query(sql)).rows, (await db.query(sql)).rows, t);
      }
      assert.ok((await r.query('SELECT COUNT(*)::int n FROM contribution_payments')).rows[0].n > 0);
    } finally {
      await r.end();
      fs.rmSync(zipDir, { recursive: true, force: true });
    }
  });
  await run.check('the download is in the audit log and shown as the last backup, without the password', async () => {
    const { last } = (await admin.get('/system/backup')).body;
    assert.equal(last.username, 'admin1');
    const log = await one("SELECT * FROM audit_logs WHERE action = 'download_backup'");
    assert.ok(log.new_values.rows > 0);
    assert.ok(!JSON.stringify(log).includes(PASS));
  });
  await run.check('too many tries are refused', async () => {
    let status;
    for (let i = 0; i < 11; i += 1) status = (await askBackup(adminToken, 'WrongPass1')).status;
    assert.equal(status, 429);
  });
  h.stopServer();

  const receipts = (await db.query('SELECT source_table, payment_id, receipt_number FROM receipts ORDER BY id')).rows;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lovebank-bk-'));

  run.section('Backup and restore');
  let folder;
  await run.check('the backup includes receipts, closed cycles and payouts', async () => {
    script('backup', h.TEST_DB, [dir]);
    folder = path.join(dir, fs.readdirSync(dir)[0]);
    const manifest = JSON.parse(fs.readFileSync(path.join(folder, 'manifest.json'), 'utf8'));
    assert.equal(manifest.counts.receipts, 4);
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
      assert.equal((await r.query('SELECT COUNT(*)::int n FROM receipts')).rows[0].n, 4);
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
