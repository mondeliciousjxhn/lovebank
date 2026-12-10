// Full backup of every LoveBank table to a dated folder on this computer.
//   npm run backup            -> your local database (backend/.env)
//   npm run prod:backup       -> the live database (asks for confirmation first)
//
// One consistent snapshot: everything is read inside a single read-only transaction.
// Each table is saved as gzip-compressed JSON lines, plus manifest.json with row counts.
// The backup contains password HASHES (not passwords) and members' personal data: keep it private.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { pool } = require('../src/config/db');
const TABLES = require('./backupTables');

const BATCH = 2000;

async function main() {
  const stamp = new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Manila' }).replace(/[: ]/g, '-').slice(0, 16);
  // npm runs scripts inside backend/, so a folder you type is read from where you ran the command (INIT_CWD).
  const base = process.argv[2] ? path.resolve(process.env.INIT_CWD || process.cwd(), process.argv[2]) : path.join(__dirname, '..', 'backups');
  const outDir = path.join(base, `lovebank-backup-${stamp}`);
  fs.mkdirSync(outDir, { recursive: true });

  const client = await pool.connect();
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const db = (await client.query('SELECT current_database() AS name, version() AS version')).rows[0];
    const migrations = (await client.query('SELECT filename FROM schema_migrations ORDER BY filename')).rows.map((r) => r.filename);
    const counts = {};

    for (const table of TABLES) {
      const gz = zlib.createGzip();
      const file = fs.createWriteStream(path.join(outDir, `${table}.jsonl.gz`));
      gz.pipe(file);
      let lastId = 0;
      let total = 0;
      for (;;) {
        // Every backed-up table has a numeric key (usually "id"); read in key order, 2,000 rows at a time.
        const key = TABLES.keyOf(table);
        const { rows } = await client.query(
          `SELECT ${key} AS k, row_to_json(t)::text AS j FROM ${table} t WHERE ${key} > $1 ORDER BY ${key} LIMIT ${BATCH}`,
          [lastId]
        );
        if (rows.length === 0) break;
        for (const r of rows) gz.write(`${r.j}\n`);
        total += rows.length;
        lastId = rows[rows.length - 1].k;
      }
      gz.end();
      await new Promise((resolve, reject) => { file.on('finish', resolve); file.on('error', reject); });
      counts[table] = total;
      console.log(`  ${table.padEnd(22)} ${String(total).padStart(7)} rows`);
    }

    const cash = (await client.query(
      "SELECT COALESCE(SUM(CASE WHEN direction = 'in' THEN amount ELSE -amount END), 0) AS balance FROM cash_transactions"
    )).rows[0].balance;
    await client.query('COMMIT');

    const manifest = {
      app: 'LoveBank',
      format: 1,
      createdAt: new Date().toISOString(),
      source: process.env.LOVEBANK_TARGET === 'production' ? 'production' : 'local',
      database: db.name,
      postgres: db.version.split(' ').slice(0, 2).join(' '),
      migrations,
      counts,
      cashBalance: Number(cash).toFixed(2),
    };
    fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
    console.log(`\nBackup saved to: ${outDir}`);
    console.log(`Cash balance at backup time: ${manifest.cashBalance}`);
    console.log('Keep this folder private: it contains members\' personal data and password hashes.');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error('Backup failed:', err.message);
  process.exitCode = 1;
});
