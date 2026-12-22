// Loads a backup folder into an EMPTY LoveBank database (after `npm run migrate` on it).
//   npm run restore -- <backup folder>        -> your local database (backend/.env)
//   npm run prod:restore -- <backup folder>   -> the live database (asks for confirmation first)
//
// Safety: refuses if the database already has members, users or money records, or if its
// migrations differ from the backup's. Everything runs in ONE transaction: all or nothing.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { pool } = require('../src/config/db');
const TABLES = require('./backupTables');

const BATCH = 1000;

function readLines(file) {
  const text = zlib.gunzipSync(fs.readFileSync(file)).toString('utf8');
  return text.split('\n').filter(Boolean);
}

// Inserts JSON lines as-is (no number conversion), so amounts keep every centavo.
async function insertRows(client, table, lines) {
  for (let i = 0; i < lines.length; i += BATCH) {
    const json = `[${lines.slice(i, i + BATCH).join(',')}]`;
    await client.query(`INSERT INTO ${table} SELECT * FROM json_populate_recordset(NULL::${table}, $1::json)`, [json]);
  }
}

async function main() {
  const folder = process.argv[2];
  if (!folder) throw new Error('Usage: npm run restore -- <backup folder>');
  // npm runs scripts inside backend/, so the folder is read from where you ran the command (INIT_CWD).
  const dir = path.resolve(process.env.INIT_CWD || process.cwd(), folder);
  const manifestFile = path.join(dir, 'manifest.json');
  if (!fs.existsSync(manifestFile)) throw new Error(`No manifest.json in ${dir}. Is this a LoveBank backup folder?`);
  const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
  if (manifest.app !== 'LoveBank' || manifest.format !== 1) throw new Error('This is not a LoveBank backup (format 1).');

  const client = await pool.connect();
  try {
    // 1. Same migrations?
    const migrations = (await client.query('SELECT filename FROM schema_migrations ORDER BY filename')).rows.map((r) => r.filename);
    if (JSON.stringify(migrations) !== JSON.stringify(manifest.migrations)) {
      throw new Error(`The database migrations do not match the backup.\n  Backup:   ${manifest.migrations.join(', ')}\n`
        + `  Database: ${migrations.join(', ') || '(none)'}\nRun "npm run migrate" with the same LoveBank version first.`);
    }
    // Backups made before Phase 13.1 do not contain the receipt and year-end tables.
    const tables = TABLES.filter((t) => t in manifest.counts);
    const hasReceipts = 'receipts' in manifest.counts;
    // 2. Empty? (system_settings is filled by the migrations and is replaced.)
    for (const table of TABLES.filter((t) => t !== 'system_settings')) {
      const { rows } = await client.query(`SELECT EXISTS (SELECT 1 FROM ${table}) AS has`);
      if (rows[0].has) throw new Error(`The database is not empty (table "${table}" has rows). Restore only into a new, empty database.`);
    }

    await client.query('BEGIN');
    // updated_at triggers would overwrite the saved times; switch them off for this transaction only.
    await client.query('ALTER TABLE loans DISABLE TRIGGER loans_set_updated_at');
    // The backup has its own receipts (with their original numbers): do not issue new ones.
    // Older backups have none, so then the payments get new receipt numbers as they are loaded.
    if (hasReceipts) {
      await client.query('ALTER TABLE contribution_payments DISABLE TRIGGER contribution_payments_issue_receipt');
      await client.query('ALTER TABLE loan_payments DISABLE TRIGGER loan_payments_issue_receipt');
      await client.query('ALTER TABLE contribution_advances DISABLE TRIGGER contribution_advances_issue_receipt');
    }
    await client.query('DELETE FROM system_settings');
    let loanLinks = [];
    for (const table of tables) {
      let lines = readLines(path.join(dir, `${table}.jsonl.gz`));
      if (lines.length !== manifest.counts[table]) {
        throw new Error(`${table}: the file has ${lines.length} rows but the manifest says ${manifest.counts[table]}. The backup may be damaged.`);
      }
      // Loans and loan applications point at each other: insert loans without the link, then add it back.
      if (table === 'loans') {
        loanLinks = lines.map((l) => JSON.parse(l)).filter((l) => l.application_id).map((l) => [l.id, l.application_id]);
        lines = lines.map((l) => {
          const o = JSON.parse(l);
          if (!o.application_id) return l;
          return JSON.stringify({ ...o, application_id: null });
        });
      }
      await insertRows(client, table, lines);
      if (table === 'loan_applications') {
        for (const [loanId, appId] of loanLinks) {
          await client.query('UPDATE loans SET application_id = $2 WHERE id = $1', [loanId, appId]);
        }
      }
      console.log(`  ${table.padEnd(22)} ${String(lines.length).padStart(7)} rows`);
    }
    await client.query('ALTER TABLE loans ENABLE TRIGGER loans_set_updated_at');
    if (hasReceipts) {
      await client.query('ALTER TABLE contribution_payments ENABLE TRIGGER contribution_payments_issue_receipt');
      await client.query('ALTER TABLE loan_payments ENABLE TRIGGER loan_payments_issue_receipt');
      await client.query('ALTER TABLE contribution_advances ENABLE TRIGGER contribution_advances_issue_receipt');
    }
    // New records must get ids after the restored ones.
    for (const table of tables.filter((t) => TABLES.keyOf(t) === 'id')) {
      await client.query(
        `SELECT setval(pg_get_serial_sequence('${table}', 'id'), COALESCE((SELECT MAX(id) FROM ${table}), 0) + 1, false)`
      );
    }
    const cash = (await client.query(
      "SELECT COALESCE(SUM(CASE WHEN direction = 'in' THEN amount ELSE -amount END), 0) AS balance FROM cash_transactions"
    )).rows[0].balance;
    if (Number(cash).toFixed(2) !== manifest.cashBalance) {
      throw new Error(`Cash balance after restore (${Number(cash).toFixed(2)}) differs from the backup (${manifest.cashBalance}). Nothing was saved.`);
    }
    await client.query('COMMIT');
    console.log(`\nRestore complete. Cash balance: ${manifest.cashBalance} (matches the backup).`);
    console.log('Open Reports -> Financial summary and check that it says "Reconciliation: OK".');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error(`Restore failed: ${err.message}`);
  process.exitCode = 1;
});
