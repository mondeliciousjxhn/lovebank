const { pool } = require('../config/db');
const { contributionReceiptOn } = require('./receiptModel');
const { escapeLike, createFilter } = require('../utils/sql');

const run = (client) => client || pool;

const BASE_FROM = `
  FROM contributions c
  JOIN members m ON m.id = c.member_id
  JOIN contribution_periods p ON p.id = c.contribution_period_id
`;

const SELECT_FIELDS = `
  c.id, c.member_id, c.contribution_period_id,
  c.number_of_heads_snapshot, c.head_value_snapshot, c.expected_amount, c.actual_amount,
  (c.expected_amount - c.actual_amount) AS balance,
  c.status, c.status_overridden, c.last_payment_date, c.remarks, c.created_at, c.updated_at,
  m.member_number, m.first_name, m.middle_name, m.last_name, m.status AS member_status,
  p.year, p.month, p.cutoff_number, p.cutoff_date, p.due_date,
  EXISTS (
    SELECT 1 FROM contribution_payments cp
     WHERE cp.contribution_id = c.id AND cp.is_void = FALSE AND cp.payment_date > p.due_date
  ) AS paid_late
`;

const NAME_SEARCH = `
  (m.member_number ILIKE ?
   OR CONCAT_WS(' ', m.first_name, m.middle_name, m.last_name) ILIKE ?
   OR CONCAT_WS(' ', m.last_name, m.first_name) ILIKE ?)
`;

function contributionFilter(f) {
  const filter = createFilter();
  if (f.memberId) filter.add('c.member_id = ?', f.memberId);
  if (f.periodId) filter.add('c.contribution_period_id = ?', f.periodId);
  if (f.year) filter.add('p.year = ?', f.year);
  if (f.month) filter.add('p.month = ?', f.month);
  if (f.cutoff) filter.add('p.cutoff_number = ?', f.cutoff);
  if (f.status) filter.add('c.status = ?', f.status);
  if (f.q) {
    // the same search pattern is used three times, so it is added once and referenced three times
    filter.params.push(`%${escapeLike(f.q)}%`);
    return withExtra(filter, NAME_SEARCH.replace(/\?/g, `$${filter.params.length}`));
  }
  return { where: filter.where(), params: filter.params };
}

// Adds one extra raw condition to an existing filter.
function withExtra(filter, rawCondition) {
  const base = filter.where();
  const where = base ? `${base} AND ${rawCondition}` : `WHERE ${rawCondition}`;
  return { where, params: filter.params };
}

const SORTS = {
  cutoff_date: ['p.cutoff_date'],
  name: ['LOWER(m.last_name)', 'LOWER(m.first_name)'],
  member_number: ['m.member_number'],
  status: ['c.status'],
  expected: ['c.expected_amount'],
  actual: ['c.actual_amount'],
};

async function list(filters, { page, limit, sort, order }) {
  const { where, params } = contributionFilter(filters);
  const direction = order === 'desc' ? 'DESC' : 'ASC';
  const orderBy = SORTS[sort]
    ? SORTS[sort].map((column) => `${column} ${direction}`).concat('c.id ASC').join(', ')
    : 'p.cutoff_date DESC, LOWER(m.last_name) ASC, LOWER(m.first_name) ASC, c.id ASC';

  const count = await pool.query(`SELECT COUNT(*)::int AS total ${BASE_FROM} ${where}`, params);
  const dataParams = [...params, limit, (page - 1) * limit];
  const { rows } = await pool.query(
    `SELECT ${SELECT_FIELDS} ${BASE_FROM} ${where}
     ORDER BY ${orderBy}
     LIMIT $${dataParams.length - 1} OFFSET $${dataParams.length}`,
    dataParams
  );
  return { rows, total: count.rows[0].total };
}

// Totals for the cards at the top of the monitoring page (all rows matching the filters).
async function summary(filters) {
  const { where, params } = contributionFilter(filters);
  const { rows } = await pool.query(
    `SELECT
       COALESCE(SUM(c.expected_amount), 0) AS total_expected,
       COALESCE(SUM(c.actual_amount), 0) AS total_actual,
       COUNT(*)::int AS total,
       COUNT(*) FILTER (WHERE c.status = 'paid')::int AS paid,
       COUNT(*) FILTER (WHERE c.status = 'partial')::int AS partial,
       COUNT(*) FILTER (WHERE c.status = 'pending')::int AS pending,
       COUNT(*) FILTER (WHERE c.status = 'no_contribution')::int AS no_contribution
     ${BASE_FROM} ${where}`,
    params
  );
  return rows[0];
}

async function findById(id, client) {
  const { rows } = await run(client).query(
    `SELECT ${SELECT_FIELDS} ${BASE_FROM} WHERE c.id = $1`,
    [id]
  );
  return rows[0] || null;
}

// Locks the contribution row so two people recording payments at once are handled one at a time.
async function lockById(client, id) {
  const { rows } = await client.query(
    `SELECT c.id, c.member_id, c.expected_amount, c.status, c.status_overridden, c.remarks,
            p.cutoff_date, p.due_date, p.year, m.member_number
       FROM contributions c
       JOIN contribution_periods p ON p.id = c.contribution_period_id
       JOIN members m ON m.id = c.member_id
      WHERE c.id = $1
      FOR UPDATE OF c`,
    [id]
  );
  return rows[0] || null;
}

async function paidTotal(client, contributionId) {
  const { rows } = await client.query(
    `SELECT COALESCE(SUM(amount), 0) AS paid
       FROM contribution_payments
      WHERE contribution_id = $1 AND is_void = FALSE`,
    [contributionId]
  );
  return rows[0].paid;
}

async function lastPaymentDate(client, contributionId) {
  const { rows } = await client.query(
    `SELECT MAX(payment_date) AS last_date
       FROM contribution_payments
      WHERE contribution_id = $1 AND is_void = FALSE`,
    [contributionId]
  );
  return rows[0].last_date;
}

async function updateTotals(client, id, { actualAmount, status, lastPaymentDate: lastDate, overridden, updatedBy, remarks }) {
  await client.query(
    `UPDATE contributions
        SET actual_amount = $1, status = $2, last_payment_date = $3,
            status_overridden = $4, updated_by = $5, remarks = COALESCE($6, remarks)
      WHERE id = $7`,
    [actualAmount, status, lastDate, overridden, updatedBy, remarks === undefined ? null : remarks, id]
  );
}

async function setMark(client, id, { overridden, status, remarks, updatedBy }) {
  await client.query(
    `UPDATE contributions
        SET status_overridden = $1, status = $2, remarks = $3, updated_by = $4
      WHERE id = $5`,
    [overridden, status, remarks, updatedBy, id]
  );
}

async function findRecentDuplicate(client, { contributionId, amount, paymentDate, method, reference }) {
  const { rows } = await client.query(
    `SELECT id FROM contribution_payments
      WHERE contribution_id = $1 AND amount = $2 AND payment_date = $3 AND payment_method = $4
        AND COALESCE(reference_number, '') = COALESCE($5, '')
        AND is_void = FALSE
        AND created_at > NOW() - INTERVAL '30 seconds'
      LIMIT 1`,
    [contributionId, amount, paymentDate, method, reference]
  );
  return rows[0] || null;
}

async function insertPayment(client, p) {
  const { rows } = await client.query(
    `INSERT INTO contribution_payments
       (contribution_id, amount, payment_date, payment_method, reference_number, remarks, recorded_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING id`,
    [p.contributionId, p.amount, p.paymentDate, p.method, p.reference, p.remarks, p.recordedBy]
  );
  return rows[0].id;
}

// Finds a payment and the contribution it belongs to (so we can lock the contribution first).
async function findPaymentWithContribution(client, paymentId) {
  const { rows } = await client.query(
    'SELECT id, contribution_id FROM contribution_payments WHERE id = $1',
    [paymentId]
  );
  return rows[0] || null;
}

async function lockPayment(client, paymentId) {
  const { rows } = await client.query(
    'SELECT * FROM contribution_payments WHERE id = $1 FOR UPDATE',
    [paymentId]
  );
  return rows[0] || null;
}

async function voidPayment(client, paymentId, { voidedBy, reason }) {
  await client.query(
    `UPDATE contribution_payments
        SET is_void = TRUE, voided_at = NOW(), voided_by = $1, void_reason = $2
      WHERE id = $3`,
    [voidedBy, reason, paymentId]
  );
}

const PAYMENT_SELECT = `
  cp.id, cp.contribution_id, cp.amount, cp.payment_date, cp.payment_method, cp.reference_number,
  cp.remarks, cp.is_void, cp.voided_at, cp.void_reason, cp.created_at, cp.advance_id,
  u.username AS recorded_by_username, vu.username AS voided_by_username,
  c.member_id, c.number_of_heads_snapshot, c.expected_amount, c.status AS contribution_status,
  m.member_number, m.first_name, m.middle_name, m.last_name,
  p.year, p.month, p.cutoff_number, p.cutoff_date, p.due_date,
  (cp.payment_date > p.due_date) AS is_late,
  rc.receipt_number
`;

const PAYMENT_FROM = `
  FROM contribution_payments cp
  JOIN contributions c ON c.id = cp.contribution_id
  JOIN members m ON m.id = c.member_id
  JOIN contribution_periods p ON p.id = c.contribution_period_id
  JOIN users u ON u.id = cp.recorded_by
  LEFT JOIN users vu ON vu.id = cp.voided_by
  LEFT JOIN receipts rc ON ${contributionReceiptOn('rc', 'cp')}
`;

function paymentFilter(f) {
  const filter = createFilter();
  if (f.memberId) filter.add('c.member_id = ?', f.memberId);
  if (f.year) filter.add('p.year = ?', f.year);
  if (f.month) filter.add('p.month = ?', f.month);
  if (f.cutoff) filter.add('p.cutoff_number = ?', f.cutoff);
  if (f.from) filter.add('cp.payment_date >= ?', f.from);
  if (f.to) filter.add('cp.payment_date <= ?', f.to);
  if (!f.includeVoid) filter.add('cp.is_void = ?', false);
  if (f.q) {
    const like = `%${escapeLike(f.q)}%`;
    filter.params.push(like);
    const n = filter.params.length;
    return withExtra(filter, NAME_SEARCH.replace(/\?/g, `$${n}`));
  }
  return { where: filter.where(), params: filter.params };
}

const PAYMENT_SORTS = {
  payment_date: ['cp.payment_date'],
  amount: ['cp.amount'],
  name: ['LOWER(m.last_name)', 'LOWER(m.first_name)'],
  cutoff_date: ['p.cutoff_date'],
};

async function listPayments(filters, { page, limit, sort, order }) {
  const { where, params } = paymentFilter(filters);
  const direction = order === 'asc' ? 'ASC' : 'DESC';
  const orderBy = PAYMENT_SORTS[sort]
    ? PAYMENT_SORTS[sort].map((column) => `${column} ${direction}`).concat('cp.id DESC').join(', ')
    : 'cp.payment_date DESC, cp.id DESC';

  const totals = await pool.query(
    `SELECT COUNT(*)::int AS total,
            COALESCE(SUM(cp.amount) FILTER (WHERE cp.is_void = FALSE), 0) AS total_collected
       ${PAYMENT_FROM} ${where}`,
    params
  );
  const dataParams = [...params, limit, (page - 1) * limit];
  const { rows } = await pool.query(
    `SELECT ${PAYMENT_SELECT} ${PAYMENT_FROM} ${where}
     ORDER BY ${orderBy}
     LIMIT $${dataParams.length - 1} OFFSET $${dataParams.length}`,
    dataParams
  );
  return { rows, total: totals.rows[0].total, totalCollected: totals.rows[0].total_collected };
}

async function listPaymentsForContribution(contributionId) {
  const { rows } = await pool.query(
    `SELECT ${PAYMENT_SELECT} ${PAYMENT_FROM}
      WHERE cp.contribution_id = $1
      ORDER BY cp.id ASC`,
    [contributionId]
  );
  return rows;
}

async function findPaymentById(id, client) {
  const { rows } = await run(client).query(
    `SELECT ${PAYMENT_SELECT} ${PAYMENT_FROM} WHERE cp.id = $1`,
    [id]
  );
  return rows[0] || null;
}

async function listPeriods() {
  const { rows } = await pool.query(
    `SELECT id, year, month, cutoff_number, cutoff_date, due_date
       FROM contribution_periods
      ORDER BY cutoff_date DESC`
  );
  return rows;
}

module.exports = {
  list,
  summary,
  findById,
  lockById,
  paidTotal,
  lastPaymentDate,
  updateTotals,
  setMark,
  findRecentDuplicate,
  insertPayment,
  findPaymentWithContribution,
  lockPayment,
  voidPayment,
  findPaymentById,
  listPayments,
  listPaymentsForContribution,
  listPeriods,
};
