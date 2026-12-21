// Full backup of every LoveBank table to a dated folder on this computer.
//   npm run backup            -> your local database (backend/.env)
//   npm run prod:backup       -> the live database (asks for confirmation first)
//
// The contents are described in src/services/backupService.js.
// The backup contains password HASHES (not passwords) and members' personal data: keep it private.
const fs = require('fs');
const path = require('path');
const { pool } = require('../src/config/db');
const { stamp, createBackup } = require('../src/services/backupService');

async function main() {
  // npm runs scripts inside backend/, so a folder you type is read from where you ran the command (INIT_CWD).
  const base = process.argv[2] ? path.resolve(process.env.INIT_CWD || process.cwd(), process.argv[2]) : path.join(__dirname, '..', 'backups');
  const outDir = path.join(base, `lovebank-backup-${stamp()}`);
  fs.mkdirSync(outDir, { recursive: true });
  try {
    const manifest = await createBackup(
      process.env.LOVEBANK_TARGET === 'production' ? 'production' : 'local',
      (name, data, count) => {
        fs.writeFileSync(path.join(outDir, name), data);
        if (count !== undefined) console.log(`  ${name.replace('.jsonl.gz', '').padEnd(22)} ${String(count).padStart(7)} rows`);
      }
    );
    console.log(`\nBackup saved to: ${outDir}`);
    console.log(`Cash balance at backup time: ${manifest.cashBalance}`);
    console.log('Keep this folder private: it contains members\' personal data and password hashes.');
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error('Backup failed:', err.message);
  process.exitCode = 1;
});
