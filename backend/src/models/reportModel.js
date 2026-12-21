const { pool } = require('../config/db');
const { createFilter } = require('../utils/sql');

// Read-only report queries. Every query is parameterized; date filters are Manila dates (YYYY-MM-DD).
// `limit` is MAX_ROWS + 1 so the service can tell when a report is too big.

const NAME = "concat_ws(' ', m.first_name, m.middle_name, m.last_name)";

// Adds optional from/to/member conditions. `dateExpr` is the SQL date the range applies to.
function rangeFilter(f, dateExpr, memberExpr = 'm.id') {
  const filter = createFilter();
  if (f.from) filter.add(`${dateExpr} >= ?`, f.from);
  if (f.to) filter.add(`${dateExpr} <= ?`, f.to);
  if (f.memberId && memberExpr) filter.add(`${memberExpr} = ?`, f.memberId);
  return filter;
}

const q = async (sql, params) => (await pool.query(sql, params)).rows;

// ---------------------------------------------------------------- contributions

function contributionPayments(f, limit) {
  const w = rangeFilter(f, 'cp.payment_date');
  w.add('cp.is_void = ?', false);
  return q(
    `SELECT cp.id, cp.payment_date, m.member_number, ${NAME} AS member_name, p.cutoff_date,
            cp.amount, cp.payment_method, cp.reference_number, u.username AS recorded_by
       FROM contribution_payments cp
       JOIN contributions c ON c.id = cp.contribution_id
       JOIN contribution_periods p ON p.id = c.contribution_period_id
       JOIN members m ON m.id = c.member_id
       LEFT JOIN users u ON u.id = cp.recorded_by
       ${w.where()}
      ORDER BY cp.payment_date, cp.id
      LIMIT ${limit}`,
    w.params
  );
}

function contributionPaymentsPerDay(f) {
  const w = rangeFilter(f, 'cp.payment_date');
  w.add('cp.is_void = ?', false);
  return q(
    `SELECT cp.payment_date, COUNT(*)::int AS payments, SUM(cp.amount) AS amount
       FROM contribution_payments cp
       JOIN contributions c ON c.id = cp.contribution_id
       JOIN members m ON m.id = c.member_id
       ${w.where()}
      GROUP BY cp.payment_date ORDER BY cp.payment_date`,
    w.params
  );
}

function contributionMonthly(f) {
  const w = rangeFilter(f, 'cp.payment_date');
  w.add('cp.is_void = ?', false);
  return q(
    `SELECT to_char(cp.payment_date, 'YYYY-MM') AS month, COUNT(*)::int AS payments,
            COUNT(DISTINCT c.member_id)::int AS members, SUM(cp.amount) AS amount
       FROM contribution_payments cp
       JOIN contributions c ON c.id = cp.contribution_id
       JOIN members m ON m.id = c.member_id
       ${w.where()}
      GROUP BY 1 ORDER BY 1`,
    w.params
  );
}

function contributionPerMember(f, limit) {
  const w = rangeFilter(f, 'p.cutoff_date');
  return q(
    `SELECT m.member_number, ${NAME} AS member_name, m.number_of_heads, m.status AS member_status,
            COUNT(*)::int AS cutoffs,
            SUM(c.expected_amount) AS expected, SUM(c.actual_amount) AS paid,
            SUM(GREATEST(c.expected_amount - c.actual_amount, 0)) AS unpaid,
            COUNT(*) FILTER (WHERE c.status = 'paid')::int AS paid_count,
            COUNT(*) FILTER (WHERE c.status = 'partial')::int AS partial_count,
            COUNT(*) FILTER (WHERE c.status = 'no_contribution')::int AS no_contribution_count,
            COUNT(*) FILTER (WHERE c.status = 'pending')::int AS pending_count
       FROM contributions c
       JOIN contribution_periods p ON p.id = c.contribution_period_id
       JOIN members m ON m.id = c.member_id
       ${w.where()}
      GROUP BY m.id ORDER BY m.member_number
      LIMIT ${limit}`,
    w.params
  );
}

function contributionPerCutoff(f, limit) {
  const w = rangeFilter(f, 'p.cutoff_date');
  return q(
    `SELECT p.cutoff_date, p.cutoff_number, COUNT(*)::int AS members,
            SUM(c.expected_amount) AS expected, SUM(c.actual_amount) AS collected,
            CASE WHEN SUM(c.expected_amount) > 0
                 THEN ROUND(SUM(c.actual_amount) * 100 / SUM(c.expected_amount), 1) END AS rate,
            COUNT(*) FILTER (WHERE c.status = 'paid')::int AS paid_count,
            COUNT(*) FILTER (WHERE c.status = 'partial')::int AS partial_count,
            COUNT(*) FILTER (WHERE c.status = 'pending')::int AS pending_count,
            COUNT(*) FILTER (WHERE c.status = 'no_contribution')::int AS no_contribution_count
       FROM contributions c
       JOIN contribution_periods p ON p.id = c.contribution_period_id
       JOIN members m ON m.id = c.member_id
       ${w.where()}
      GROUP BY p.id ORDER BY p.cutoff_date
      LIMIT ${limit}`,
    w.params
  );
}

function contributionsWithStatus(f, status, limit) {
  const w = rangeFilter(f, 'p.cutoff_date');
  w.add('c.status = ?', status);
  return q(
    `SELECT p.cutoff_date, p.cutoff_number, m.member_number, ${NAME} AS member_name,
            c.number_of_heads_snapshot AS heads, c.expected_amount AS expected, c.actual_amount AS paid,
            c.expected_amount - c.actual_amount AS short, c.status_overridden, c.last_payment_date
       FROM contributions c
       JOIN contribution_periods p ON p.id = c.contribution_period_id
       JOIN members m ON m.id = c.member_id
       ${w.where()}
      ORDER BY p.cutoff_date, m.member_number
      LIMIT ${limit}`,
    w.params
  );
}

// A payment is late when it was paid after its due date (the cutoff date; December's are due in the month chosen in the settings).
function latePayments(f, limit) {
  const w = rangeFilter(f, 'cp.payment_date');
  w.add('cp.is_void = ?', false);
  return q(
    `SELECT cp.payment_date, p.due_date AS cutoff_date, (cp.payment_date - p.due_date)::int AS days_late,
            m.member_number, ${NAME} AS member_name, cp.amount, cp.payment_method
       FROM contribution_payments cp
       JOIN contributions c ON c.id = cp.contribution_id
       JOIN contribution_periods p ON p.id = c.contribution_period_id
       JOIN members m ON m.id = c.member_id
       ${w.where()} AND cp.payment_date > p.due_date
      ORDER BY cp.payment_date, cp.id
      LIMIT ${limit}`,
    w.params
  );
}

function expectedVsActualMonthly(f) {
  const w = rangeFilter(f, 'p.cutoff_date');
  return q(
    `SELECT to_char(p.cutoff_date, 'YYYY-MM') AS month,
            SUM(c.expected_amount) AS expected, SUM(c.actual_amount) AS collected,
            SUM(c.actual_amount) - SUM(c.expected_amount) AS difference,
            CASE WHEN SUM(c.expected_amount) > 0
                 THEN ROUND(SUM(c.actual_amount) * 100 / SUM(c.expected_amount), 1) END AS rate
       FROM contributions c
       JOIN contribution_periods p ON p.id = c.contribution_period_id
       JOIN members m ON m.id = c.member_id
       ${w.where()}
      GROUP BY 1 ORDER BY 1`,
    w.params
  );
}

// ---------------------------------------------------------------- loans

// Paid, waivers (positive adjustments) and charges (negative adjustments) per loan.
const LOAN_SUMS = `
  LEFT JOIN LATERAL (
    SELECT COALESCE(SUM(amount), 0) AS paid, MAX(payment_date) AS last_payment_date
      FROM loan_payments WHERE loan_id = l.id AND is_void = FALSE
  ) pay ON TRUE
  LEFT JOIN LATERAL (
    SELECT COALESCE(SUM(amount), 0) AS net FROM loan_adjustments WHERE loan_id = l.id AND is_void = FALSE
  ) adj ON TRUE
`;

function loansReleased(f, limit) {
  const w = rangeFilter(f, 'l.release_date');
  w.add('l.release_date IS NOT NULL AND l.status <> ?', 'cancelled');
  return q(
    `SELECT l.id, l.release_date, l.loan_reference, m.member_number, ${NAME} AS member_name,
            l.principal_amount, l.interest_rate, l.interest_method, l.interest_amount, l.total_payable,
            l.loan_term_months, l.due_date, l.status
       FROM loans l JOIN members m ON m.id = l.member_id
       ${w.where()}
      ORDER BY l.release_date, l.id
      LIMIT ${limit}`,
    w.params
  );
}

// Loans in the given statuses. The date range applies to `dateExpr` only when one is given.
function loansByStatus(f, statuses, limit, dateExpr = null) {
  const filter = createFilter();
  if (dateExpr && f.from) filter.add(`${dateExpr} >= ?`, f.from);
  if (dateExpr && f.to) filter.add(`${dateExpr} <= ?`, f.to);
  if (f.memberId) filter.add('m.id = ?', f.memberId);
  filter.add('l.status = ANY(?)', statuses);
  return q(
    `SELECT l.id, l.loan_reference, l.loan_date, l.release_date, l.due_date, m.member_number,
            ${NAME} AS member_name, m.contact_number, l.principal_amount, l.total_payable,
            pay.paid, pay.last_payment_date, adj.net AS adjustments,
            l.total_payable - pay.paid - adj.net AS balance, l.status
       FROM loans l JOIN members m ON m.id = l.member_id
       ${LOAN_SUMS}
       ${filter.where()}
      ORDER BY l.release_date NULLS LAST, l.id
      LIMIT ${limit}`,
    filter.params
  );
}

function loanRepayments(f, limit) {
  const w = rangeFilter(f, 'lp.payment_date');
  w.add('lp.is_void = ?', false);
  return q(
    `SELECT lp.id, lp.payment_date, l.loan_reference, m.member_number, ${NAME} AS member_name,
            lp.amount, lp.payment_method, lp.reference_number, u.username AS recorded_by
       FROM loan_payments lp
       JOIN loans l ON l.id = lp.loan_id
       JOIN members m ON m.id = l.member_id
       LEFT JOIN users u ON u.id = lp.recorded_by
       ${w.where()}
      ORDER BY lp.payment_date, lp.id
      LIMIT ${limit}`,
    w.params
  );
}

function memberLoans(memberId, limit) {
  return q(
    `SELECT l.id, l.loan_reference, l.loan_date, l.release_date, l.principal_amount, l.total_payable,
            pay.paid, adj.net AS adjustments,
            CASE WHEN l.status IN ('pending', 'approved', 'cancelled') THEN 0
                 ELSE l.total_payable - pay.paid - adj.net END AS balance,
            l.status
       FROM loans l
       ${LOAN_SUMS}
      WHERE l.member_id = $1
      ORDER BY l.loan_date, l.id
      LIMIT ${limit}`,
    [memberId]
  );
}

function memberLoanPayments(memberId, limit) {
  return q(
    `SELECT lp.payment_date, l.loan_reference, lp.amount, lp.payment_method, lp.reference_number,
            lp.is_void, lp.void_reason
       FROM loan_payments lp JOIN loans l ON l.id = lp.loan_id
      WHERE l.member_id = $1
      ORDER BY lp.payment_date, lp.id
      LIMIT ${limit}`,
    [memberId]
  );
}

function loanAdjustments(f, limit) {
  const w = rangeFilter(f, "(a.created_at AT TIME ZONE 'Asia/Manila')::date");
  return q(
    `SELECT (a.created_at AT TIME ZONE 'Asia/Manila')::date AS adjustment_date, l.loan_reference,
            m.member_number, ${NAME} AS member_name, a.amount, a.reason, u.username AS adjusted_by,
            a.is_void, a.void_reason
       FROM loan_adjustments a
       JOIN loans l ON l.id = a.loan_id
       JOIN members m ON m.id = l.member_id
       LEFT JOIN users u ON u.id = a.adjusted_by
       ${w.where()}
      ORDER BY a.created_at, a.id
      LIMIT ${limit}`,
    w.params
  );
}

// ---------------------------------------------------------------- cash / financial

// Net (in - out) per ledger type, optionally between dates. Reversal rows cancel their originals.
function ledgerNetByType({ from = null, to = null, before = null } = {}) {
  const w = createFilter();
  if (from) w.add('transaction_date >= ?', from);
  if (to) w.add('transaction_date <= ?', to);
  if (before) w.add('transaction_date < ?', before);
  return q(
    `SELECT transaction_type,
            COALESCE(SUM(CASE WHEN direction = 'in' THEN amount ELSE -amount END), 0) AS net
       FROM cash_transactions ${w.where()}
      GROUP BY transaction_type`,
    w.params
  );
}

function ledgerEntries(f, limit) {
  const w = createFilter();
  if (f.from) w.add('t.transaction_date >= ?', f.from);
  if (f.to) w.add('t.transaction_date <= ?', f.to);
  return q(
    `SELECT t.id, t.transaction_date, t.transaction_type, t.direction, t.amount, t.description,
            t.reverses_id, m.member_number, u.username AS recorded_by
       FROM cash_transactions t
       LEFT JOIN members m ON m.id = t.member_id
       LEFT JOIN users u ON u.id = t.recorded_by
       ${w.where()}
      ORDER BY t.transaction_date, t.id
      LIMIT ${limit}`,
    w.params
  );
}

// Totals straight from the source records (not from the ledger), for reconciliation.
async function sourceTotals() {
  const rows = await q(
    `SELECT
       (SELECT COALESCE(SUM(amount), 0) FROM contribution_payments WHERE is_void = FALSE) AS contribution_in,
       (SELECT COALESCE(SUM(amount), 0) FROM loan_payments
         WHERE is_void = FALSE AND payment_method <> 'payout_deduction') AS loan_repayment_in,
       (SELECT COALESCE(SUM(principal_amount), 0) FROM loans
         WHERE release_date IS NOT NULL AND status <> 'cancelled') AS loan_release_out,
       (SELECT COALESCE(SUM(amount), 0) FROM manual_cash_entries
         WHERE is_void = FALSE AND direction = 'in') AS manual_in,
       (SELECT COALESCE(SUM(amount), 0) FROM manual_cash_entries
         WHERE is_void = FALSE AND direction = 'out') AS manual_out,
       (SELECT COALESCE(SUM(net_payout), 0) FROM cycle_payouts
         WHERE is_void = FALSE AND net_payout > 0) AS payout_out`
  );
  return rows[0];
}

// ---------------------------------------------------------------- member: my transactions

function memberTransactions(memberId, f, limit) {
  const w = createFilter();
  w.add('x.member_id = ?', memberId);
  if (f.from) w.add('x.txn_date >= ?', f.from);
  if (f.to) w.add('x.txn_date <= ?', f.to);
  return q(
    `SELECT * FROM (
       SELECT c.member_id, cp.payment_date AS txn_date, 'contribution' AS kind,
              p.cutoff_date AS cutoff_date, NULL::text AS loan_reference,
              cp.amount, cp.payment_method, cp.reference_number,
              CASE WHEN cp.is_void THEN 'voided' ELSE 'valid' END AS state, cp.created_at, cp.id,
              rc.receipt_number
         FROM contribution_payments cp
         JOIN contributions c ON c.id = cp.contribution_id
         JOIN contribution_periods p ON p.id = c.contribution_period_id
         LEFT JOIN receipts rc ON rc.source_table = 'contribution_payments' AND rc.payment_id = cp.id
       UNION ALL
       SELECT l.member_id, l.release_date, 'loan_release', NULL, l.loan_reference,
              l.principal_amount, NULL, NULL,
              CASE WHEN l.status = 'cancelled' THEN 'cancelled' ELSE 'valid' END, l.released_at, l.id,
              NULL
         FROM loans l WHERE l.release_date IS NOT NULL
       UNION ALL
       SELECT l.member_id, lp.payment_date, 'loan_payment', NULL, l.loan_reference,
              lp.amount, lp.payment_method, lp.reference_number,
              CASE WHEN lp.is_void THEN 'voided' ELSE 'valid' END, lp.created_at, lp.id,
              rc.receipt_number
         FROM loan_payments lp JOIN loans l ON l.id = lp.loan_id
         LEFT JOIN receipts rc ON rc.source_table = 'loan_payments' AND rc.payment_id = lp.id
     ) x
     ${w.where()}
     ORDER BY x.txn_date DESC, x.created_at DESC, x.id DESC
     LIMIT ${limit}`,
    w.params
  );
}

module.exports = {
  contributionPayments,
  contributionPaymentsPerDay,
  contributionMonthly,
  contributionPerMember,
  contributionPerCutoff,
  contributionsWithStatus,
  latePayments,
  expectedVsActualMonthly,
  loansReleased,
  loansByStatus,
  loanRepayments,
  memberLoans,
  memberLoanPayments,
  loanAdjustments,
  ledgerNetByType,
  ledgerEntries,
  sourceTotals,
  memberTransactions,
};
