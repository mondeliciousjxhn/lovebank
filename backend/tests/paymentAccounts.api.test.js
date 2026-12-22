// Phase 23 API tests: the "Pay by QR" cards.
//   npm run test:api            (in the backend folder)
const assert = require('assert/strict');
const h = require('./helpers/testServer');

const PASS = 'Passw0rd!x';
const run = h.createRunner();
let db;
const one = async (sql, params = []) => (await db.query(sql, params)).rows[0];

const png = (size = 200) => Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(size - 8, 7)]).toString('base64');
const jpg = Buffer.concat([Buffer.from('ffd8ffe0', 'hex'), Buffer.alloc(100, 9)]).toString('base64');
const card = (extra = {}) => ({
  method: 'gcash', account_name: 'Test Account', account_number: '0900 000 0000', for_contribution: true, for_loan: false,
  note: 'Send a screenshot', is_active: true, image: png(), password: PASS, ...extra,
});

async function main() {
  console.log(`Preparing test database "${h.TEST_DB}" ...`);
  await h.resetDatabase();
  h.seedUser('admin1', 'TempPass123', 'admin');
  h.seedUser('admin2', 'TempPass123', 'admin');
  h.seedUser('mod1', 'TempPass123', 'moderator');
  await h.startServer();
  db = h.testPool();
  const admin = h.api(await h.loginAndActivate('admin1', 'TempPass123', PASS));
  const admin2 = h.api(await h.loginAndActivate('admin2', 'TempPass123', PASS));
  const mod = h.api(await h.loginAndActivate('mod1', 'TempPass123', PASS));
  await admin.post('/members', { first_name: 'Ana', last_name: 'Pay', number_of_heads: 1, username: 'payAna', password: 'TempPass123' });
  const member = h.api(await h.loginAndActivate('payAna', 'TempPass123', PASS));
  const count = async () => (await one('SELECT COUNT(*)::int n FROM payment_accounts')).n;

  run.section('Who can see and change the cards');
  let id;
  await run.check('an Admin adds a card; the image comes back unchanged', async () => {
    const r = await admin.post('/payment-accounts', card());
    assert.equal(r.status, 201, JSON.stringify(r.body));
    id = r.body.account.id;
    assert.equal(r.body.account.image, `data:image/png;base64,${png()}`);
  });
  await run.check('members and Moderators see the card; a visitor does not', async () => {
    for (const who of [member, mod]) {
      const r = await who.get('/payment-accounts');
      assert.equal(r.status, 200);
      assert.equal(r.body.accounts.length, 1);
      assert.equal(r.body.accounts[0].account_number, '0900 000 0000');
    }
    assert.equal((await h.api().get('/payment-accounts')).status, 401);
  });
  await run.check('members, Moderators and visitors cannot add, change or delete, even with their right password', async () => {
    for (const [who, status] of [[member, 403], [mod, 403], [h.api(), 401]]) {
      assert.equal((await who.post('/payment-accounts', card())).status, status);
      assert.equal((await who.put(`/payment-accounts/${id}`, card({ account_number: '666' }))).status, status);
      assert.equal((await who.post(`/payment-accounts/${id}/delete`, { password: PASS })).status, status);
    }
    assert.equal(await count(), 1);
    assert.equal((await one('SELECT account_number a FROM payment_accounts')).a, '0900 000 0000');
  });
  await run.check('a wrong or missing password changes nothing and does not sign the Admin out', async () => {
    assert.equal((await admin.post('/payment-accounts', card({ password: 'WrongPass1' }))).body.code, 'WRONG_PASSWORD');
    assert.equal((await admin.put(`/payment-accounts/${id}`, card({ account_number: '666', password: 'WrongPass1' }))).body.code, 'WRONG_PASSWORD');
    assert.equal((await admin.post(`/payment-accounts/${id}/delete`, { password: 'WrongPass1' })).body.code, 'WRONG_PASSWORD');
    assert.equal((await admin.put(`/payment-accounts/${id}`, card({ password: undefined }))).status, 422);
    assert.equal((await one('SELECT account_number a FROM payment_accounts')).a, '0900 000 0000');
    assert.equal((await admin.get('/payment-accounts')).status, 200);
  });

  run.section('What a card may hold');
  await run.check('only real PNG or JPG images, at most 1 MB', async () => {
    const b64 = (s) => Buffer.from(s).toString('base64');
    for (const image of [b64('<svg onload="alert(1)"/>'), b64('GIF89a......'), b64('<html>')]) {
      assert.equal((await admin.post('/payment-accounts', card({ image }))).body.code, 'IMAGE_TYPE');
    }
    assert.equal((await admin.post('/payment-accounts', card({ image: 'not base64!' }))).status, 422);
    assert.equal((await admin.post('/payment-accounts', card({ image: undefined }))).body.code, 'IMAGE_REQUIRED');
    assert.equal((await admin.post('/payment-accounts', card({ image: png(1024 * 1024 + 1) }))).body.code, 'IMAGE_TOO_LARGE');
    const huge = await admin.post('/payment-accounts', card({ image: png(3 * 1024 * 1024) }));
    assert.equal(huge.status, 413);
    assert.match(huge.body.message, /1 MB/);
    assert.equal(await count(), 1);
  });
  await run.check('exactly 1 MB is accepted', async () => {
    const r = await admin2.post('/payment-accounts', card({ image: png(1024 * 1024), account_name: 'Big' }));
    assert.equal(r.status, 201, JSON.stringify(r.body).slice(0, 200));
    assert.equal((await admin2.post(`/payment-accounts/${r.body.account.id}/delete`, { password: PASS })).status, 200);
  });
  await run.check('cash, a missing name, or neither contribution nor loan is refused', async () => {
    for (const bad of [{ method: 'cash' }, { account_name: '  ' }, { account_number: '' }, { for_contribution: false, for_loan: false }, { is_active: 'yes' }]) {
      assert.equal((await admin2.post('/payment-accounts', card(bad))).status, 422, JSON.stringify(bad));
    }
    assert.equal(await count(), 1);
  });

  run.section('Changes');
  await run.check('editing without a new image keeps the image; the audit log has old and new details, no password or image', async () => {
    const r = await admin2.put(`/payment-accounts/${id}`, card({ image: undefined, account_number: '0911', for_loan: true, note: '' }));
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.account.image, `data:image/png;base64,${png()}`);
    assert.deepEqual([r.body.account.account_number, r.body.account.for_loan, r.body.account.note], ['0911', true, null]);
    const log = await one("SELECT * FROM audit_logs WHERE action = 'update_payment_account' ORDER BY id DESC LIMIT 1");
    assert.equal(log.old_values.account_number, '0900 000 0000');
    assert.equal(log.new_values.account_number, '0911');
    assert.equal(log.old_values.image_sha256, log.new_values.image_sha256);
    const text = JSON.stringify((await db.query("SELECT * FROM audit_logs WHERE module = 'payment_accounts'")).rows);
    assert.ok(!text.includes(PASS) && !text.includes(png().slice(0, 40)));
  });
  await run.check('a new image is seen in the audit log as a new fingerprint', async () => {
    const r = await admin2.put(`/payment-accounts/${id}`, card({ image: jpg }));
    assert.ok(r.body.account.image.startsWith('data:image/jpeg;base64,'));
    const log = await one("SELECT * FROM audit_logs WHERE action = 'update_payment_account' ORDER BY id DESC LIMIT 1");
    assert.notEqual(log.old_values.image_sha256, log.new_values.image_sha256);
  });
  await run.check('a hidden card is seen only by Admins', async () => {
    await admin2.put(`/payment-accounts/${id}`, card({ image: undefined, is_active: false }));
    assert.equal((await member.get('/payment-accounts')).body.accounts.length, 0);
    assert.equal((await mod.get('/payment-accounts')).body.accounts.length, 0);
    assert.equal((await admin.get('/payment-accounts')).body.accounts.length, 1);
  });
  await run.check('Fresh Start keeps the cards', async () => {
    const r = await admin2.post('/system/fresh-start', { phrase: 'FRESH START', password: PASS });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(await count(), 1);
  });
  await run.check('deleting removes the card and keeps its details in the audit log; unknown cards are 404', async () => {
    assert.equal((await admin2.post(`/payment-accounts/${id}/delete`, { password: PASS })).status, 200);
    assert.equal(await count(), 0);
    assert.equal((await one("SELECT old_values o FROM audit_logs WHERE action = 'delete_payment_account' ORDER BY id DESC LIMIT 1")).o.account_name, 'Test Account');
    assert.equal((await admin2.put(`/payment-accounts/${id}`, card())).status, 404);
  });
  await run.check('too many tries are refused; reading still works; other requests keep the small size limit', async () => {
    let status;
    for (let i = 0; i < 21; i += 1) status = (await admin.post(`/payment-accounts/${id}/delete`, { password: 'WrongPass1' })).status;
    assert.equal(status, 429);
    assert.equal((await admin.get('/payment-accounts')).status, 200);
    assert.equal((await admin.post('/members', { first_name: 'x'.repeat(200 * 1024) })).status, 413);
  });

  h.stopServer();
  await db.end();
  process.exitCode = run.summary() ? 1 : 0;
}

main().catch((err) => {
  console.error(err);
  console.error(h.serverLog());
  h.stopServer();
  process.exit(1);
});
