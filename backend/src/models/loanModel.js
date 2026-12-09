const { pool } = require('../config/db');
const { escapeLike, createFilter } = require('../utils/sql');

const run = (client) => client || pool;

// Loans that have money out and are not finished yet.
const ACTIVE_STATUSES = ['released', 'partially_paid', 'overdue'];
// Loans that count toward the "most unpaid loans per member" limit.
const UNPAID_STATUSES = ['pending', 'approved', 'released', 'partially_paid', 'overdue'];

const BASE_FROM = `
  FROM loans l
  JOIN members m ON m.id = l.member_id
  JOIN users rb ON rb.id = l.registered_by
  LEFT JOIN users relb ON relb.id = l.released_by
  LEFT JOIN users cb ON cb.id = l.cancelled_by
  LEFT JOIN users ab ON ab.id = l.approved_by
  LEFT JOIN LATERAL (
    SELECT COALESCE(SUM(amount), 0) AS paid, MAX(payment_date) AS last_payment_date
      FROM loan_payments WHERE loan_id = l.id AND is_void = FALSE
  ) pay ON TRUE
  LEFT JOIN LATERAL (
    SELECT COALESCE(SUM(amount), 0) AS net
      FROM loan_adjustments WHERE loan_id = l.id AND is_void = FALSE
  ) adj ON TRUE
`;

const SELECT_FIELDS = `
  l.id, l.member_id, l.loan_reference, l.principal_amount, l.interest_rate, l.interest_method,
  l.interest_amount, l.total_payable, l.loan_term_months, l.loan_date, l.release_date, l.released_at,
  l.due_date, l.status, l.remarks, l.application_id, l.cancelled_at, l.cancel_reason,
  l.created_at, l.updated_at,
  rb.username AS registered_by_username, relb.username AS released_by_username,
  cb.username AS cancelled_by_username, l.approved_at, l.registered_by, l.approved_by,
  ab.username AS approved_by_username,
  m.member_number, m.first_name, m.middle_name, m.last_name, m.status AS member_status,
  pay.paid AS amount_paid, pay.last_payment_date, adj.net AS adjustments_total,
  (l.total_payable - pay.paid - adj.net) AS balance
`;

const NAME_SEARCH = `
  (m.member_number ILIKE ?
   OR l.loan_reference ILIKE ?
   OR CONCAT_WS(' ', m.first_name, m.middle_name, m.last_name) ILIKE ?
   OR CONCAT_WS(' ', m.last_name, m.first_name) ILIKE ?)
`;

function loanFilter(f) {
  const filter = createFilter();
  if (f.memberId) filter.add('l.member_id = ?', f.memberId);
  if (f.status === 'active') filter.add('l.status = ANY(?::text[])', ACTIVE_STATUSES);
  else if (f.status) filter.add('l.status = ?', f.status);
  if (f.from) filter.add('l.loan_date >= ?', f.from);
  if (f.to) filter.add('l.loan_date <= ?', f.to);
  let where = filter.where();
  if (f.q) {
    filter.params.push(`%${escapeLike(f.q)}%`);
    const cond = NAME_SEARCH.replace(/\?/g, `$${filter.params.length}`);
    where = where ? `${where} AND ${cond}` : `WHERE ${cond}`;
  }
  return { where, params: filter.params };
}

const SORTS = {
  loan_date: ['l.loan_date'],
  reference: ['l.loan_reference'],
  name: ['LOWER(m.last_name)', 'LOWER(m.first_name)'],
  principal: ['l.principal_amount'],
  due_date: ['l.due_date'],
  status: ['l.status'],
  balance: ['(l.total_payable - pay.paid - adj.net)'],
};

async function list(filters, { page, limit, sort, order }) {
  const { where, params } = loanFilter(filters);
  const direction = order === 'asc' ? 'ASC' : 'DESC';
  const orderBy = SORTS[sort]
    ? SORTS[sort].map((c) => `${c} ${direction}`).concat('l.id DESC').join(', ')
    : 'l.loan_date DESC, l.id DESC';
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

// Totals for the cards above the loan list (all loans matching the filters).
async function summary(filters) {
  const { where, params } = loanFilter(filters);
  const { rows } = await pool.query(
    `SELECT
       COUNT(*)::int AS total,
       COUNT(*) FILTER (WHERE l.status = 'pending')::int AS pending,
       COUNT(*) FILTER (WHERE l.status = 'approved')::int AS approved,
       COUNT(*) FILTER (WHERE l.status = ANY($${params.length + 1}::text[]))::int AS active,
       COUNT(*) FILTER (WHERE l.status = 'overdue')::int AS overdue,
       COUNT(*) FILTER (WHERE l.status = 'fully_paid')::int AS fully_paid,
       COUNT(*) FILTER (WHERE l.status = 'cancelled')::int AS cancelled,
       COALESCE(SUM(l.principal_amount) FILTER (WHERE l.release_date IS NOT NULL AND l.status <> 'cancelled'), 0) AS total_released,
       COALESCE(SUM(pay.paid) FILTER (WHERE l.status <> 'cancelled'), 0) AS total_repaid,
       COALESCE(SUM(l.total_payable - pay.paid - adj.net)
                FILTER (WHERE l.status = ANY($${params.length + 1}::text[])), 0) AS total_outstanding
     ${BASE_FROM} ${where}`,
    [...params, ACTIVE_STATUSES]
  );
  return rows[0];
}

async function findById(id, client) {
  const { rows } = await run(client).query(
    `SELECT ${SELECT_FIELDS} ${BASE_FROM} WHERE l.id = $1`,
    [id]
  );
  return rows[0] || null;
}

// Locks the loan row so changes to one loan happen one at a time.
async function lockById(client, id) {
  const { rows } = await client.query(
    `SELECT l.*, m.member_number, m.first_name, m.last_name
       FROM loans l JOIN members m ON m.id = l.member_id
      WHERE l.id = $1
      FOR UPDATE OF l`,
    [id]
  );
  return rows[0] || null;
}

async function nextReference(client) {
  const { rows } = await client.query("SELECT nextval('loan_reference_seq') AS n");
  return `LN-${String(rows[0].n).padStart(4, '0')}`;
}

async function insertLoan(client, loan) {
  const { rows } = await client.query(
    `INSERT INTO loans
       (member_id, loan_reference, principal_amount, interest_rate, interest_method, interest_amount,
        total_payable, loan_term_months, loan_date, due_date, status, remarks, registered_by,
        application_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'pending', $11, $12, $13)
     RETURNING id`,
    [
      loan.memberId, loan.reference, loan.principal, loan.rate, loan.method, loan.interest,
      loan.total, loan.termMonths, loan.loanDate, loan.dueDate, loan.remarks, loan.registeredBy,
      loan.applicationId || null,
    ]
  );
  return rows[0].id;
}

async function countUnpaidForMember(client, memberId) {
  const { rows } = await client.query(
    'SELECT COUNT(*)::int AS n FROM loans WHERE member_id = $1 AND status = ANY($2::text[])',
    [memberId, UNPAID_STATUSES]
  );
  return rows[0].n;
}

async function markReleased(client, id, { releaseDate, releasedBy, dueDate }) {
  await client.query(
    `UPDATE loans
        SET status = 'released', release_date = $1, released_at = NOW(), released_by = $2, due_date = $3
      WHERE id = $4`,
    [releaseDate, releasedBy, dueDate, id]
  );
}

async function setStatus(client, id, status) {
  await client.query('UPDATE loans SET status = $1 WHERE id = $2 AND status <> $1', [status, id]);
}

async function markApproved(client, id, { approvedBy }) {
  await client.query(
    "UPDATE loans SET status = 'approved', approved_by = $1, approved_at = NOW() WHERE id = $2 AND status = 'pending'",
    [approvedBy, id]
  );
}

async function markCancelled(client, id, { cancelledBy, reason }) {
  await client.query(
    `UPDATE loans
        SET status = 'cancelled', cancelled_at = NOW(), cancelled_by = $1, cancel_reason = $2
      WHERE id = $3`,
    [cancelledBy, reason, id]
  );
}

// ---- instalments ----

async function insertInstallments(client, loanId, installments) {
  for (const inst of installments) {
    await client.query(
      `INSERT INTO loan_installments
         (loan_id, installment_number, due_date, principal_due, interest_due, amount_due)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [loanId, inst.installmentNumber, inst.dueDate, inst.principal, inst.interest, inst.amount]
    );
  }
}

async function listInstallments(loanId, client) {
  const { rows } = await run(client).query(
    `SELECT id, installment_number, due_date, principal_due, interest_due, amount_due
       FROM loan_installments WHERE loan_id = $1 ORDER BY installment_number`,
    [loanId]
  );
  return rows;
}

// Valid totals for one loan:
//   paid    = valid repayments
//   credit  = valid repayments + valid adjustments that reduce the balance
//   charge  = valid adjustments that increase the balance (as a positive number)
//   adjNet  = sum of all valid adjustments (signed)
async function totals(loanId, client) {
  const { rows } = await run(client).query(
    `SELECT
       (SELECT COALESCE(SUM(amount), 0) FROM loan_payments WHERE loan_id = $1 AND is_void = FALSE) AS paid,
       (SELECT COALESCE(SUM(amount), 0) FROM loan_adjustments WHERE loan_id = $1 AND is_void = FALSE AND amount > 0) AS reductions,
       (SELECT COALESCE(-SUM(amount), 0) FROM loan_adjustments WHERE loan_id = $1 AND is_void = FALSE AND amount < 0) AS charges`,
    [loanId]
  );
  return rows[0];
}

// ---- repayments ----

const PAYMENT_SELECT = `
  lp.id, lp.loan_id, lp.amount, lp.payment_date, lp.payment_method, lp.reference_number,
  lp.remarks, lp.is_void, lp.voided_at, lp.void_reason, lp.created_at,
  u.username AS recorded_by_username, vu.username AS voided_by_username,
  l.loan_reference, l.member_id, l.status AS loan_status,
  m.member_number, m.first_name, m.middle_name, m.last_name,
  rc.receipt_number
`;

const PAYMENT_FROM = `
  FROM loan_payments lp
  JOIN loans l ON l.id = lp.loan_id
  JOIN members m ON m.id = l.member_id
  JOIN users u ON u.id = lp.recorded_by
  LEFT JOIN users vu ON vu.id = lp.voided_by
  LEFT JOIN receipts rc ON rc.source_table = 'loan_payments' AND rc.payment_id = lp.id
`;

async function findRecentDuplicate(client, { loanId, amount, paymentDate, method, reference }) {
  const { rows } = await client.query(
    `SELECT id FROM loan_payments
      WHERE loan_id = $1 AND amount = $2 AND payment_date = $3 AND payment_method = $4
        AND COALESCE(reference_number, '') = COALESCE($5, '')
        AND is_void = FALSE
        AND created_at > NOW() - INTERVAL '10 minutes'
      LIMIT 1`,
    [loanId, amount, paymentDate, method, reference]
  );
  return rows[0] || null;
}

async function insertPayment(client, p) {
  const { rows } = await client.query(
    `INSERT INTO loan_payments
       (loan_id, amount, payment_date, payment_method, reference_number, remarks, recorded_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING id`,
    [p.loanId, p.amount, p.paymentDate, p.method, p.reference, p.remarks, p.recordedBy]
  );
  return rows[0].id;
}

async function findPaymentLoanId(client, paymentId) {
  const { rows } = await client.query('SELECT loan_id FROM loan_payments WHERE id = $1', [paymentId]);
  return rows[0] ? rows[0].loan_id : null;
}

async function lockPayment(client, paymentId) {
  const { rows } = await client.query('SELECT * FROM loan_payments WHERE id = $1 FOR UPDATE', [paymentId]);
  return rows[0] || null;
}

async function voidPayment(client, paymentId, { voidedBy, reason }) {
  await client.query(
    `UPDATE loan_payments SET is_void = TRUE, voided_at = NOW(), voided_by = $1, void_reason = $2
      WHERE id = $3`,
    [voidedBy, reason, paymentId]
  );
}

async function listPaymentsForLoan(loanId) {
  const { rows } = await pool.query(
    `SELECT ${PAYMENT_SELECT} ${PAYMENT_FROM} WHERE lp.loan_id = $1 ORDER BY lp.payment_date, lp.id`,
    [loanId]
  );
  return rows;
}

function paymentFilter(f) {
  const filter = createFilter();
  if (f.memberId) filter.add('l.member_id = ?', f.memberId);
  if (f.loanId) filter.add('lp.loan_id = ?', f.loanId);
  if (f.from) filter.add('lp.payment_date >= ?', f.from);
  if (f.to) filter.add('lp.payment_date <= ?', f.to);
  if (!f.includeVoid) filter.add('lp.is_void = ?', false);
  let where = filter.where();
  if (f.q) {
    filter.params.push(`%${escapeLike(f.q)}%`);
    const cond = NAME_SEARCH.replace(/\?/g, `$${filter.params.length}`);
    where = where ? `${where} AND ${cond}` : `WHERE ${cond}`;
  }
  return { where, params: filter.params };
}

const PAYMENT_SORTS = {
  payment_date: ['lp.payment_date'],
  amount: ['lp.amount'],
  name: ['LOWER(m.last_name)', 'LOWER(m.first_name)'],
  reference: ['l.loan_reference'],
};

async function listPayments(filters, { page, limit, sort, order }) {
  const { where, params } = paymentFilter(filters);
  const direction = order === 'asc' ? 'ASC' : 'DESC';
  const orderBy = PAYMENT_SORTS[sort]
    ? PAYMENT_SORTS[sort].map((c) => `${c} ${direction}`).concat('lp.id DESC').join(', ')
    : 'lp.payment_date DESC, lp.id DESC';
  const totalsResult = await pool.query(
    `SELECT COUNT(*)::int AS total,
            COALESCE(SUM(lp.amount) FILTER (WHERE lp.is_void = FALSE), 0) AS total_collected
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
  return {
    rows,
    total: totalsResult.rows[0].total,
    totalCollected: totalsResult.rows[0].total_collected,
  };
}

// ---- adjustments ----

async function insertAdjustment(client, a) {
  const { rows } = await client.query(
    `INSERT INTO loan_adjustments (loan_id, amount, reason, adjusted_by)
     VALUES ($1, $2, $3, $4) RETURNING id`,
    [a.loanId, a.amount, a.reason, a.adjustedBy]
  );
  return rows[0].id;
}

async function findAdjustmentLoanId(client, adjustmentId) {
  const { rows } = await client.query('SELECT loan_id FROM loan_adjustments WHERE id = $1', [adjustmentId]);
  return rows[0] ? rows[0].loan_id : null;
}

async function lockAdjustment(client, adjustmentId) {
  const { rows } = await client.query('SELECT * FROM loan_adjustments WHERE id = $1 FOR UPDATE', [adjustmentId]);
  return rows[0] || null;
}

async function voidAdjustment(client, adjustmentId, { voidedBy, reason }) {
  await client.query(
    `UPDATE loan_adjustments SET is_void = TRUE, voided_at = NOW(), voided_by = $1, void_reason = $2
      WHERE id = $3`,
    [voidedBy, reason, adjustmentId]
  );
}

async function listAdjustmentsForLoan(loanId) {
  const { rows } = await pool.query(
    `SELECT a.id, a.loan_id, a.amount, a.reason, a.is_void, a.voided_at, a.void_reason, a.created_at,
            u.username AS adjusted_by_username, vu.username AS voided_by_username
       FROM loan_adjustments a
       JOIN users u ON u.id = a.adjusted_by
       LEFT JOIN users vu ON vu.id = a.voided_by
      WHERE a.loan_id = $1
      ORDER BY a.id`,
    [loanId]
  );
  return rows;
}

// Every cash ledger row for one loan: its release (and any reversal) plus its repayments.
async function ledgerForLoan(loanId) {
  const { rows } = await pool.query(
    `SELECT ct.id, ct.transaction_type, ct.direction, ct.amount, ct.transaction_date, ct.source_table,
            ct.source_id, ct.reverses_id, ct.description, ct.created_at, u.username AS recorded_by_username
       FROM cash_transactions ct
       JOIN users u ON u.id = ct.recorded_by
      WHERE (ct.source_table = 'loans' AND ct.source_id = $1)
         OR (ct.source_table = 'loan_payments'
             AND ct.source_id IN (SELECT id FROM loan_payments WHERE loan_id = $1))
      ORDER BY ct.id`,
    [loanId]
  );
  return rows;
}

// Released loans that are not finished (their Overdue status depends on today's date).
async function listOpenReleasedIds() {
  const { rows } = await pool.query(
    'SELECT id FROM loans WHERE status = ANY($1::text[]) ORDER BY id',
    [ACTIVE_STATUSES]
  );
  return rows.map((r) => r.id);
}

module.exports = {
  ACTIVE_STATUSES,
  UNPAID_STATUSES,
  list,
  summary,
  findById,
  lockById,
  nextReference,
  insertLoan,
  countUnpaidForMember,
  markReleased,
  setStatus,
  markApproved,
  markCancelled,
  insertInstallments,
  listInstallments,
  totals,
  findRecentDuplicate,
  insertPayment,
  findPaymentLoanId,
  lockPayment,
  voidPayment,
  listPaymentsForLoan,
  listPayments,
  insertAdjustment,
  findAdjustmentLoanId,
  lockAdjustment,
  voidAdjustment,
  listAdjustmentsForLoan,
  ledgerForLoan,
  listOpenReleasedIds,
};
