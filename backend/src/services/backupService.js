// Full backup of every LoveBank table, used by "npm run backup" / "prod:backup" (a folder) and by
// Administration > Backups (Admin only, one ZIP file). Both have the same contents, and
// scripts/restore.js loads either (extract the ZIP first).
//
// One consistent snapshot: everything is read inside a single read-only transaction.
// Each table is gzip-compressed JSON lines, plus manifest.json with row counts.
// The backup contains password HASHES (not passwords) and members' personal data: keep it private.
const zlib = require('zlib');
const { once } = require('events');
const archiver = require('archiver');
const { pool } = require('../config/db');
const TABLES = require('../../scripts/backupTables');
const { confirmPassword } = require('./passwordCheck');
const { logAudit } = require('./auditService');

const BATCH = 2000;

// Manila date and time for file names: 2026-12-21-14-30
const stamp = () => new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Manila' }).replace(/[: ]/g, '-').slice(0, 16);

async function readTable(client, table) {
  const gz = zlib.createGzip();
  const chunks = [];
  gz.on('data', (chunk) => chunks.push(chunk));
  // Every backed-up table has a numeric key (usually "id"); read in key order, 2,000 rows at a time.
  const key = TABLES.keyOf(table);
  let lastId = 0;
  let count = 0;
  for (;;) {
    const { rows } = await client.query(
      `SELECT ${key} AS k, row_to_json(t)::text AS j FROM ${table} t WHERE ${key} > $1 ORDER BY ${key} LIMIT ${BATCH}`,
      [lastId]
    );
    if (rows.length === 0) break;
    if (!gz.write(rows.map((r) => `${r.j}\n`).join(''))) await once(gz, 'drain');
    count += rows.length;
    lastId = rows[rows.length - 1].k;
  }
  gz.end();
  await once(gz, 'end');
  return { data: Buffer.concat(chunks), count };
}

// Reads the whole database and calls addFile(name, buffer, rowCount) for each file. Returns the manifest.
async function createBackup(source, addFile) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const db = (await client.query('SELECT current_database() AS name, version() AS version')).rows[0];
    const migrations = (await client.query('SELECT filename FROM schema_migrations ORDER BY filename')).rows.map((r) => r.filename);
    const counts = {};
    for (const table of TABLES) {
      const { data, count } = await readTable(client, table);
      counts[table] = count;
      addFile(`${table}.jsonl.gz`, data, count);
    }
    const cash = (await client.query(
      "SELECT COALESCE(SUM(CASE WHEN direction = 'in' THEN amount ELSE -amount END), 0) AS balance FROM cash_transactions"
    )).rows[0].balance;
    await client.query('COMMIT');

    const manifest = {
      app: 'LoveBank',
      format: 1,
      createdAt: new Date().toISOString(),
      source,
      database: db.name,
      postgres: db.version.split(' ').slice(0, 2).join(' '),
      migrations,
      counts,
      cashBalance: Number(cash).toFixed(2),
    };
    addFile('manifest.json', Buffer.from(JSON.stringify(manifest, null, 2)));
    return manifest;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

// The ZIP is finished in memory before anything is sent, so a failure is a clear message
// and never half a file.
async function downloadBackup(password, actor, ip) {
  await confirmPassword(actor.id, password, 'No backup was made.');
  const archive = archiver('zip', { store: true }); // the files inside are already compressed
  const chunks = [];
  archive.on('data', (chunk) => chunks.push(chunk));
  const finished = once(archive, 'end'); // also rejects when the archive reports an error
  const manifest = await createBackup(
    process.env.NODE_ENV === 'production' ? 'production' : 'local',
    (name, data) => archive.append(data, { name })
  );
  await Promise.all([archive.finalize(), finished]);
  const filename = `amity-velora-backup-${stamp()}.zip`;
  await logAudit({
    userId: actor.id,
    action: 'download_backup',
    module: 'system',
    newValues: { file: filename, rows: Object.values(manifest.counts).reduce((s, n) => s + n, 0), cash_balance: manifest.cashBalance },
    ip,
  });
  return { filename, zip: Buffer.concat(chunks) };
}

// The last backup downloaded from the page (from the audit log), or null.
async function lastBackup() {
  const { rows } = await pool.query(
    `SELECT a.created_at, u.username FROM audit_logs a LEFT JOIN users u ON u.id = a.user_id
      WHERE a.action = 'download_backup' ORDER BY a.id DESC LIMIT 1`
  );
  return rows[0] || null;
}

module.exports = { stamp, createBackup, downloadBackup, lastBackup };
