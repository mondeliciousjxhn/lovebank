// Unit tests for the production settings check (no database):  npm run test:unit
const assert = require('assert/strict');
const path = require('path');
const { spawnSync } = require('child_process');
const { productionProblems } = require('../src/config/checkEnv');

let passed = 0;
const t = (name, fn) => { fn(); passed += 1; console.log(`  PASS  ${name}`); };

const GOOD = {
  NODE_ENV: 'production',
  JWT_SECRET: 'q8Zr2mVx7LpT4nW9cKb1HsY6dFj3GuXa5EoR0iNt',
  DATABASE_URL: 'postgresql://postgres.abc:pw@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres',
  DB_SSL: 'true',
  FRONTEND_URL: 'https://lovebank.netlify.app',
  BCRYPT_ROUNDS: '12',
};
const has = (env, text) => productionProblems(env).some((p) => p.includes(text));

t('good production settings pass', () => {
  assert.deepEqual(productionProblems(GOOD), []);
  assert.deepEqual(productionProblems({ ...GOOD, FRONTEND_URL: 'https://a.netlify.app, https://lovebank.example.ph' }), []);
});
t('weak or placeholder JWT_SECRET is refused', () => {
  assert.ok(has({ ...GOOD, JWT_SECRET: 'short' }, 'at least 32'));
  assert.ok(has({ ...GOOD, JWT_SECRET: 'change_this_to_a_long_random_secret_value' }, 'placeholder'));
});
t('database must be the hosted one, with SSL', () => {
  assert.ok(has({ ...GOOD, DATABASE_URL: '' }, 'DATABASE_URL is missing'));
  assert.ok(has({ ...GOOD, DATABASE_URL: 'postgresql://postgres:pw@localhost:5432/lovebank' }, 'localhost'));
  assert.ok(has({ ...GOOD, DATABASE_URL: 'postgresql://postgres:[YOUR-PASSWORD]@x.supabase.com:5432/postgres' }, '[YOUR-PASSWORD]'));
  assert.ok(has({ ...GOOD, DB_SSL: 'false' }, 'DB_SSL=false'));
});
t('FRONTEND_URL must be https, not local, with no path or trailing slash', () => {
  assert.ok(has({ ...GOOD, FRONTEND_URL: '' }, 'FRONTEND_URL is missing'));
  assert.ok(has({ ...GOOD, FRONTEND_URL: 'http://lovebank.netlify.app' }, 'https://'));
  assert.ok(has({ ...GOOD, FRONTEND_URL: 'https://localhost:5173' }, 'local address'));
  assert.ok(has({ ...GOOD, FRONTEND_URL: 'https://lovebank.netlify.app/' }, 'no "/"'));
  assert.ok(has({ ...GOOD, FRONTEND_URL: 'not a url' }, 'not a valid'));
});
t('BCRYPT_ROUNDS must be 10 to 14', () => {
  assert.ok(has({ ...GOOD, BCRYPT_ROUNDS: '4' }, 'BCRYPT_ROUNDS'));
  assert.ok(has({ ...GOOD, BCRYPT_ROUNDS: '20' }, 'BCRYPT_ROUNDS'));
});
t('the server refuses to start in production with unsafe settings, and says why', () => {
  const r = spawnSync(process.execPath, [path.join(__dirname, '..', 'src', 'server.js')], {
    env: { ...process.env, ...GOOD, FRONTEND_URL: 'http://localhost:5173', PORT: '0', DOTENV_CONFIG_PATH: 'none' },
    encoding: 'utf8',
    timeout: 20000,
  });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /will not start/);
  assert.match(r.stderr, /must start with https/);
  assert.doesNotMatch(r.stderr + r.stdout, /q8Zr2mVx7/); // never prints the secret
});
t('unexpected errors are logged without database row details (no password hashes in logs)', () => {
  const { errorHandler } = require('../src/middleware/errorHandler');
  const err = Object.assign(new Error('null value in column "role" of relation "users"'), {
    code: '23502', detail: 'Failing row contains (7, admin9, $2b$12$SECRETHASHVALUE, null).',
  });
  const logged = [];
  const original = console.error;
  console.error = (...a) => logged.push(a.join(' '));
  let status; let body;
  try {
    errorHandler(err, {}, { status(s) { status = s; return this; }, json(b) { body = b; } }, () => {});
  } finally { console.error = original; }
  assert.equal(status, 500);
  assert.equal(body.message, 'Something went wrong on the server.');
  assert.match(logged.join('\n'), /\[23502\].*null value in column/);
  assert.doesNotMatch(logged.join('\n'), /SECRETHASHVALUE|Failing row/);
});
console.log(`\n${passed} passed`);
