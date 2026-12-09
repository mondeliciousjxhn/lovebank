// Runs a maintenance command against the LIVE (production) database, safely.
//
//   npm run prod:migrate
//   npm run prod:seed-admin -- <username> <temporary-password>
//   npm run prod:backup
//   npm run prod:restore -- <backup folder>      (only into an EMPTY live database)
//
// The live database address is read ONLY from backend/.env.production (never committed, never zipped),
// so your normal backend/.env always keeps pointing at your own computer's database.
// Before anything runs you see which database will be touched and must type YES.
const fs = require('fs');
const path = require('path');
const readline = require('readline');
const { spawnSync } = require('child_process');
const dotenv = require('dotenv');

const BACKEND = path.join(__dirname, '..');
const PROD_FILE = path.join(BACKEND, '.env.production');

const COMMANDS = {
  migrate: { script: 'src/utils/migrate.js', what: 'apply new database migrations' },
  'seed-admin': { script: 'src/seeds/createUser.js', what: 'create an Admin account' },
  backup: { script: 'scripts/backup.js', what: 'download a full backup to this computer (read-only)' },
  restore: { script: 'scripts/restore.js', what: 'LOAD A BACKUP into the live database (it must be empty)' },
};

function fail(message) {
  console.error(`\n${message}\n`);
  process.exit(1);
}

function describe(url) {
  try {
    const u = new URL(url);
    return { host: u.hostname, port: u.port || '5432', database: u.pathname.replace('/', ''), user: decodeURIComponent(u.username) };
  } catch {
    return null;
  }
}

async function ask(question) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const answer = await new Promise((resolve) => rl.question(question, resolve));
  rl.close();
  return answer.trim();
}

async function main() {
  const [command, ...args] = process.argv.slice(2);
  const cmd = COMMANDS[command];
  if (!cmd) fail(`Usage: node scripts/prod.js <${Object.keys(COMMANDS).join('|')}> [arguments]`);
  if (!fs.existsSync(PROD_FILE)) {
    fail('backend/.env.production was not found. Copy backend/.env.production.example to backend/.env.production\n'
      + 'and paste your Supabase "Session pooler" connection string into DATABASE_URL.');
  }
  const prod = dotenv.parse(fs.readFileSync(PROD_FILE));
  if (!prod.DATABASE_URL || prod.DATABASE_URL.includes('[YOUR-PASSWORD]')) {
    fail('DATABASE_URL in backend/.env.production is empty or still has [YOUR-PASSWORD] in it.');
  }
  const target = describe(prod.DATABASE_URL);
  if (!target) fail('DATABASE_URL in backend/.env.production is not a valid postgresql:// address.');
  if (['localhost', '127.0.0.1', '::1'].includes(target.host)) {
    fail('backend/.env.production points at this computer. It must point at the live (Supabase) database.');
  }

  console.log('\n=== LIVE DATABASE ===');
  console.log(`  Host:     ${target.host}:${target.port}`);
  console.log(`  Database: ${target.database}`);
  console.log(`  User:     ${target.user}`);
  console.log(`  Action:   ${cmd.what}\n`);
  const answer = await ask('Type YES (capital letters) to continue: ');
  if (answer !== 'YES') fail('Cancelled. Nothing was changed.');

  // Only the live values are passed on; DB_* values from your normal .env are ignored
  // because DATABASE_URL always wins.
  const env = {
    ...process.env,
    ...prod,
    NODE_ENV: 'production',
    DB_SSL: prod.DB_SSL || 'true',
    LOVEBANK_TARGET: 'production',
  };
  const result = spawnSync(process.execPath, [cmd.script, ...args], { cwd: BACKEND, env, stdio: 'inherit' });
  process.exit(result.status === null ? 1 : result.status);
}

main();
