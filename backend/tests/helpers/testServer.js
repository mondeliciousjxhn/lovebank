// Test helper: builds a fresh, separate test database, starts the API on a test port,
// and gives the tests a small HTTP client.
//
// SAFETY: it only ever touches the database named in TEST_DB_NAME (default "lovebank_test"),
// the name must end with "_test", and it refuses to run if it is the same as DB_NAME in .env.
require('dotenv').config({ quiet: true, path: require('path').join(__dirname, '..', '..', '.env') });
const path = require('path');
const { spawn, execFileSync } = require('child_process');
const { Client, Pool, types } = require('pg');

types.setTypeParser(1082, (value) => value);

const BACKEND_DIR = path.join(__dirname, '..', '..');
const TEST_DB = process.env.TEST_DB_NAME || 'lovebank_test';
const PORT = Number(process.env.TEST_PORT) || 5099;
const BASE = `http://localhost:${PORT}/api`;

function assertSafe() {
  if (!/_test$/.test(TEST_DB)) {
    throw new Error(`TEST_DB_NAME must end with "_test" (got "${TEST_DB}").`);
  }
  if (TEST_DB === process.env.DB_NAME) {
    throw new Error('TEST_DB_NAME is the same as DB_NAME. Refusing to touch your real database.');
  }
  if (process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL is set in .env. Run the tests on your own computer with local DB_* settings only.');
  }
}

const connection = (database) => ({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT) || 5432,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database,
});

// Environment for child processes: point everything at the test database.
const childEnv = () => ({
  ...process.env,
  DB_NAME: TEST_DB,
  DATABASE_URL: '',
  PORT: String(PORT),
  NODE_ENV: 'test',
  BCRYPT_ROUNDS: '4',
  JWT_SECRET: process.env.JWT_SECRET && process.env.JWT_SECRET.length >= 32
    ? process.env.JWT_SECRET
    : 'test-only-secret-0123456789-abcdefghijklmnopqrstuvwxyz',
});

async function resetDatabase() {
  assertSafe();
  const admin = new Client(connection('postgres'));
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS ${TEST_DB} WITH (FORCE)`);
  await admin.query(`CREATE DATABASE ${TEST_DB}`);
  await admin.end();
  execFileSync(process.execPath, ['src/utils/migrate.js'], { cwd: BACKEND_DIR, env: childEnv(), stdio: 'pipe' });
  // The tests run with today's real dates, which can be before the first real cycle (2027).
  // Let contribution records start from any year in the test database.
  const db = new Client(connection(TEST_DB));
  await db.connect();
  await db.query("UPDATE system_settings SET setting_value = '2000' WHERE setting_key = 'cycle_start_year'");
  await db.end();
}

function seedUser(username, password, role) {
  execFileSync(process.execPath, ['src/seeds/createUser.js', username, password, role], {
    cwd: BACKEND_DIR, env: childEnv(), stdio: 'pipe',
  });
}

let serverProcess = null;
let serverOutput = '';

async function startServer() {
  serverProcess = spawn(process.execPath, ['src/server.js'], { cwd: BACKEND_DIR, env: childEnv() });
  serverProcess.stdout.on('data', (d) => { serverOutput += d; });
  serverProcess.stderr.on('data', (d) => { serverOutput += d; });
  for (let i = 0; i < 100; i += 1) {
    try {
      const res = await fetch(`${BASE}/health`);
      if (res.ok) return;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`Server did not start:\n${serverOutput}`);
}

function stopServer() {
  if (serverProcess) serverProcess.kill();
}

// Tiny HTTP client: api(token).get('/loans') -> { status, body }
function api(token) {
  const call = async (method, url, body) => {
    const res = await fetch(`${BASE}${url}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    let data = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }
    return { status: res.status, body: data };
  };
  return {
    get: (url) => call('GET', url),
    post: (url, body = {}) => call('POST', url, body),
    put: (url, body = {}) => call('PUT', url, body),
    patch: (url, body = {}) => call('PATCH', url, body),
  };
}

// Logs in and, if needed, changes the temporary password. Returns a token.
async function loginAndActivate(username, tempPassword, newPassword) {
  let r = await api().post('/auth/login', { username, password: tempPassword });
  if (r.status !== 200) throw new Error(`Login failed for ${username}: ${JSON.stringify(r.body)}`);
  if (r.body.user.must_change_password || r.body.user.mustChangePassword) {
    const c = await api(r.body.token).post('/auth/change-password', {
      currentPassword: tempPassword, newPassword,
    });
    if (c.status !== 200) throw new Error(`Password change failed: ${JSON.stringify(c.body)}`);
    r = await api().post('/auth/login', { username, password: newPassword });
  }
  return r.body.token;
}

const testPool = () => new Pool({ ...connection(TEST_DB), max: 3 });

// Mini test runner with readable output.
function createRunner() {
  const results = [];
  let current = '';
  return {
    section(name) {
      current = name;
      console.log(`\n== ${name}`);
    },
    async check(name, fn) {
      try {
        await fn();
        results.push({ name, ok: true });
        console.log(`  PASS  ${name}`);
      } catch (err) {
        results.push({ name: `${current}: ${name}`, ok: false, err });
        console.log(`  FAIL  ${name}\n        ${err.message}`);
      }
    },
    summary() {
      const failed = results.filter((r) => !r.ok);
      console.log(`\n${results.length - failed.length} passed, ${failed.length} failed, ${results.length} total`);
      failed.forEach((f) => console.log(`  - ${f.name}`));
      return failed.length;
    },
  };
}

module.exports = {
  TEST_DB, BASE, resetDatabase, seedUser, startServer, stopServer, api, loginAndActivate,
  testPool, createRunner, serverLog: () => serverOutput,
};
