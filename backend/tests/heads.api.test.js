// Phase 22 tests: Heads can be changed until 30 January, for the whole cycle.
//   npm run test:api            (in the backend folder)
// The services are called directly with a chosen "today"; NEXT is the first cycle.
const assert = require('assert/strict');
const h = require('./helpers/testServer');

const PASS = 'Passw0rd!x';
const run = h.createRunner();
let db;
const all = async (sql, params = []) => (await db.query(sql, params)).rows;
const one = async (sql, params) => (await all(sql, params))[0];

async function main() {
  console.log(`Preparing test database "${h.TEST_DB}" ...`);
  await h.resetDatabase();
  h.seedUser('admin1', 'TempPass123', 'admin');
  h.seedUser('mod1', 'TempPass123', 'moderator');
  await h.startServer();
  db = h.testPool();
  const admin = h.api(await h.loginAndActivate('admin1', 'TempPass123', PASS));
  const { today } = await one("SELECT (NOW() AT TIME ZONE 'Asia/Manila')::date::text AS today");
  const NEXT = Number(today.slice(0, 4)) + 1;
  await db.query("UPDATE system_settings SET setting_value = $1 WHERE setting_key = 'cycle_start_year'", [String(NEXT)]);

  const newMember = async (first, heads) => {
    const r = await admin.post('/members', { first_name: first, last_name: 'Heads', number_of_heads: heads, username: `hd${first}`, password: 'TempPass123' });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    return r.body.member;
  };

  Object.assign(process.env, { DB_NAME: h.TEST_DB, DATABASE_URL: '' });
  let fakeToday = `${NEXT}-01-10`;
  require('../src/utils/dbTime').getToday = async () => fakeToday;
  const { ensureGenerated } = require('../src/services/contributionGenerationService');
  const { recordPayment, voidPayment } = require('../src/services/contributionService');
  const { recordAdvance } = require('../src/services/advanceService');
  const { changeHeads, getMemberDetail } = require('../src/services/memberService');
  const cycleModel = require('../src/models/cycleModel');
  const actor = { id: (await one("SELECT id FROM users WHERE username = 'mod1'")).id };

  const heads = (m, n) => changeHeads(m.id, n, 'Test', actor, null);
  const cutoffs = (m, year = NEXT) => all(
    `SELECT c.id, p.cutoff_date::text AS date, c.number_of_heads_snapshot AS heads, c.expected_amount AS expected, c.actual_amount AS paid, c.status
       FROM contributions c JOIN contribution_periods p ON p.id = c.contribution_period_id
      WHERE c.member_id = $1 AND p.year = $2 ORDER BY p.cutoff_date`, [m.id, year]);
  const pay = (id, amount) => recordPayment(id, { amount, payment_date: fakeToday, payment_method: 'cash' }, actor, null);
  const advance = (m, amount, payFor) => recordAdvance(m.id, { amount, payment_date: fakeToday, payment_method: 'cash', pay_for: payFor }, actor, null);
  const money = () => one(`SELECT (SELECT COUNT(*) FROM contribution_payments) p, (SELECT COUNT(*) FROM receipts) r,
    (SELECT COALESCE(SUM(CASE WHEN direction = 'in' THEN amount ELSE -amount END), 0) FROM cash_transactions) cash`);
  const refused = (promise, code) => assert.rejects(promise, (e) => { assert.equal(e.code, code, e.message); return true; });

  const [ana, ben, cris, dan, eva] = [await newMember('Ana', 1), await newMember('Ben', 1), await newMember('Cris', 3), await newMember('Dan', 2), await newMember('Eva', 1)];
  await ensureGenerated(); // 10 January: the 15 January cutoff exists

  run.section('The four examples');
  await run.check('paid, more Heads: the cutoff becomes Partial with the difference owed; money is untouched', async () => {
    await pay((await cutoffs(ana))[0].id, '500');
    const before = await money();
    await heads(ana, 2);
    const [c] = await cutoffs(ana);
    assert.deepEqual([c.heads, c.expected, c.paid, c.status], [2, '1000.00', '500.00', 'partial']);
    assert.deepEqual(await money(), before);
    await pay(c.id, '300');
    await pay(c.id, '200');
    assert.equal((await cutoffs(ana))[0].status, 'paid');
  });
  await run.check('unpaid, more or fewer Heads: the cutoff gets the new amount', async () => {
    await heads(ben, 2);
    await heads(cris, 2);
    for (const m of [ben, cris]) {
      const [c] = await cutoffs(m);
      assert.deepEqual([c.heads, c.expected, c.paid, c.status], [2, '1000.00', '0.00', 'pending']);
    }
  });
  await run.check('paid more than the new amount: refused, names the cutoff, nothing changes; allowed after voiding', async () => {
    const [c] = await cutoffs(dan);
    await pay(c.id, '1000');
    await assert.rejects(heads(dan, 1), (e) => e.code === 'HEADS_OVERPAID' && e.message.includes(`Jan 15, ${NEXT} (₱1,000.00 paid, new amount ₱500.00)`));
    assert.equal((await one('SELECT number_of_heads n FROM members WHERE id = $1', [dan.id])).n, 2);
    assert.equal((await cutoffs(dan))[0].expected, '1000.00');
    const p = await one('SELECT id FROM contribution_payments WHERE contribution_id = $1', [c.id]);
    await voidPayment(p.id, 'Heads change', actor, null);
    await heads(dan, 1);
    const [after] = await cutoffs(dan);
    assert.deepEqual([after.expected, after.status], ['500.00', 'pending']);
  });

  run.section('Advances and the dividend');
  await run.check('December paid early with 1 Head, then 2 Heads: December is Partial and the dividend uses 2', async () => {
    await advance(eva, '1000', 'december');
    await heads(eva, 2);
    const december = (await cutoffs(eva)).filter((c) => c.date.slice(5, 7) === '12');
    assert.deepEqual(december.map((c) => [c.heads, c.paid, c.status]), [[2, '500.00', 'partial'], [2, '500.00', 'partial']]);
    const [row] = await cycleModel.memberRows(NEXT, null, { memberId: eva.id });
    assert.equal(row.heads, 2);
    await advance(eva, '1000', 'december'); // the difference can be paid ahead too
    assert.ok((await cutoffs(eva)).filter((c) => c.date.slice(5, 7) === '12').every((c) => c.status === 'paid'));
  });
  await run.check('a whole year paid ahead lists the first five cutoffs and counts the rest', async () => {
    const fay = await newMember('Fay', 2);
    await advance(fay, '24000');
    await assert.rejects(heads(fay, 1), (e) => /Mar 15, .*; and 19 more\./.test(e.message));
  });
  await run.check('the audit log keeps the old and new Heads and how many cutoffs changed', async () => {
    const log = await one("SELECT old_values, new_values FROM audit_logs WHERE action = 'change_heads' AND record_id::text = $1 ORDER BY id DESC LIMIT 1", [String(eva.id)]);
    assert.equal(log.old_values.number_of_heads, 1);
    assert.equal(log.new_values.number_of_heads, 2);
    assert.equal(log.new_values.cutoffs_updated, 3);
  });

  run.section('The dates');
  await run.check('30 January is allowed and updates both January cutoffs, also the missed one', async () => {
    fakeToday = `${NEXT}-01-30`;
    await ensureGenerated();
    assert.equal((await getMemberDetail(ben.id)).heads_locked, null);
    await heads(ben, 3);
    assert.deepEqual((await cutoffs(ben)).map((c) => [c.expected, c.status]), [['1500.00', 'no_contribution'], ['1500.00', 'pending']]);
  });
  await run.check('31 January and 15 December are refused, and the member page says why', async () => {
    for (const day of ['01-31', '12-15']) {
      fakeToday = `${NEXT}-${day}`;
      await refused(heads(ben, 1), 'HEADS_LOCKED');
      assert.match((await getMemberDetail(ben.id)).heads_locked, /until 30 January/);
    }
  });
  await run.check('from 16 December it changes the next cycle only; the ending cycle keeps its Heads', async () => {
    fakeToday = `${NEXT}-12-16`;
    const before = await cutoffs(ben);
    await advance(ben, '1500');
    await heads(ben, 4);
    assert.deepEqual(await cutoffs(ben), before);
    assert.deepEqual((await cutoffs(ben, NEXT + 1)).map((c) => [c.heads, c.paid, c.status]), [[4, '1500.00', 'partial']]);
  });
  await run.check('a closed cycle is never changed', async () => {
    fakeToday = `${NEXT}-12-10`;
    await db.query(`INSERT INTO cycles (cycle_year, start_date, end_date, total_contributions, total_interest, total_heads,
                      dividend_per_head, total_deductions, total_net_payout, closed_by) VALUES ($1, $2, $3, 0, 0, 0, 0, 0, 0, $4)`,
    [NEXT, `${NEXT}-01-01`, `${NEXT}-12-15`, actor.id]);
    const before = await cutoffs(cris);
    await heads(cris, 5);
    assert.deepEqual(await cutoffs(cris), before);
  });
  await run.check('members cannot change Heads', async () => {
    const member = h.api(await h.loginAndActivate('hdAna', 'TempPass123', PASS));
    assert.equal((await member.patch(`/members/${ana.id}/heads`, { number_of_heads: 5 })).status, 403);
  });
  await run.check('the books still agree', async () => {
    assert.equal((await admin.get('/reports/financial-summary')).body.meta.reconciliation, 'OK');
  });

  h.stopServer();
  await db.end();
  await require('../src/config/db').pool.end();
  process.exitCode = run.summary() ? 1 : 0;
}

main().catch((err) => {
  console.error(err);
  console.error(h.serverLog());
  h.stopServer();
  process.exit(1);
});
