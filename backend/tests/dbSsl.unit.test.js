// Unit tests for the database certificate check:  npm run test:unit
// A tiny stand-in for PostgreSQL (SSL handshake and "ready" only) uses throwaway certificates made with openssl.
const assert = require('assert/strict');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');
const tls = require('tls');
const { execFileSync, spawnSync } = require('child_process');
const { Client } = require('pg');
const { sslConfig, withoutSslOptions } = require('../src/config/dbSsl');

const OPENSSL = ['openssl', 'C:\\Program Files\\Git\\usr\\bin\\openssl.exe'].find((c) => spawnSync(c, ['version']).status === 0);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lovebank-ssl-'));
const file = (name) => path.join(dir, name);
const ssl = (...args) => execFileSync(OPENSSL, args, { stdio: 'pipe', env: { ...process.env, OPENSSL_CONF: file('min.cnf') } });

function makeCa(name) {
  ssl('req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', `/CN=${name}`,
    '-addext', 'basicConstraints=critical,CA:TRUE', '-keyout', file(`${name}.key`), '-out', file(`${name}.crt`));
}
function makeServerCert(name, ca, host) {
  fs.writeFileSync(file(`${name}.ext`), `subjectAltName=DNS:${host}`);
  ssl('req', '-newkey', 'rsa:2048', '-nodes', '-subj', `/CN=${host}`, '-keyout', file(`${name}.key`), '-out', file(`${name}.csr`));
  ssl('x509', '-req', '-in', file(`${name}.csr`), '-CA', file(`${ca}.crt`), '-CAkey', file(`${ca}.key`), '-CAcreateserial',
    '-days', '2', '-extfile', file(`${name}.ext`), '-out', file(`${name}.crt`));
}

function startServer(name) {
  const secureContext = tls.createSecureContext({ key: fs.readFileSync(file(`${name}.key`)), cert: fs.readFileSync(file(`${name}.crt`)) });
  const server = net.createServer((socket) => {
    socket.on('error', () => {});
    socket.once('data', () => {
      socket.write('S');
      const secure = new tls.TLSSocket(socket, { isServer: true, secureContext });
      secure.on('error', () => {});
      secure.once('data', () => secure.write(Buffer.from([0x52, 0, 0, 0, 8, 0, 0, 0, 0, 0x5a, 0, 0, 0, 5, 0x49]))); // login OK, ready
    });
  });
  return new Promise((resolve) => { server.listen(0, 'localhost', () => resolve(server)); });
}

async function connect(name, ca, search = '') {
  const server = await startServer(name);
  const url = `postgresql://u:p@localhost:${server.address().port}/db${search}`;
  const client = new Client({ connectionString: withoutSslOptions(url), ssl: sslConfig(file(`${ca}.crt`)), connectionTimeoutMillis: 5000 });
  client.on('error', () => {});
  try {
    await client.connect();
  } finally {
    client.connection.stream.destroy();
    server.close();
  }
}

let passed = 0;
const t = async (name, fn) => { await fn(); passed += 1; console.log(`  PASS  ${name}`); };

(async () => {
  await t('a missing or damaged certificate file stops with a clear message', () => {
    fs.writeFileSync(file('bad.crt'), 'not a certificate');
    assert.throws(() => sslConfig(file('none.crt')), /database certificate .* is missing or not valid/);
    assert.throws(() => sslConfig(file('bad.crt')), /database certificate .* is missing or not valid/);
  });
  await t('SSL options are removed from DATABASE_URL; everything else stays', () => {
    const base = 'postgresql://postgres.abc:p%40w@x.pooler.supabase.com:5432/postgres';
    assert.equal(withoutSslOptions(base), base);
    assert.equal(withoutSslOptions(`${base}?sslmode=no-verify`), base);
    assert.equal(withoutSslOptions(`${base}?ssl=0&application_name=a&uselibpqcompat=true&%73slmode=disable`), `${base}?application_name=a`);
  });

  if (!OPENSSL) {
    console.log('  SKIPPED  connection checks: openssl was not found (it comes with Git for Windows)');
  } else {
    fs.writeFileSync(file('min.cnf'), '[req]\ndistinguished_name=dn\n[dn]\n');
    makeCa('ca');
    makeCa('otherca');
    makeServerCert('good', 'ca', 'localhost');
    makeServerCert('wronghost', 'ca', 'somewhere-else.example');
    makeServerCert('impostor', 'otherca', 'localhost');

    await t('the real server is accepted', () => connect('good', 'ca'));
    await t('a certificate from another authority is refused', () => assert.rejects(connect('impostor', 'ca'), /certificate/));
    await t('a certificate for another address is refused', () => assert.rejects(connect('wronghost', 'ca'), { code: 'ERR_TLS_CERT_ALTNAME_INVALID' }));
    await t('sslmode in DATABASE_URL cannot switch the check off', async () => {
      for (const s of ['?sslmode=no-verify', '?sslmode=disable', '?ssl=0', '?uselibpqcompat=true&sslmode=require']) {
        await assert.rejects(connect('impostor', 'ca', s), /certificate/);
      }
    });
  }
  console.log(`\n${passed} passed`);
})().catch((err) => { console.error(err); process.exitCode = 1; })
  .finally(() => fs.rmSync(dir, { recursive: true, force: true }));
