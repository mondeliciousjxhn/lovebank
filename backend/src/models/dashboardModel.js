const { pool } = require('../config/db');

// All dashboard numbers are aggregated in SQL (one row per question), never by loading records.
// Dates are Manila dates passed in from the service ('YYYY-MM-DD').

const ACTIVE_LOAN = "('released', 'partially_paid', 'overdue')";

// Outstanding balance of a loan = total payable - valid payments - valid adjustments.
const LOAN_BALANCE = `
  (l.total_payable
   - COALESCE((SELECT SUM(amount) FROM loan_payments WHERE loan_id = l.id AND is_void = FALSE), 0)
   - COALESCE((SELECT SUM(amount) FROM loan_adjustments WHERE loan_id = l.id AND is_void = FALSE), 0))
`;

async function staffCards({ monthStart, monthEnd }) {
  const { rows } = await pool.query(
    `SELECT
       (SELECT COALESCE(SUM(amount), 0) FROM contribution_payments WHERE is_void = FALSE) AS contributions_collected,
       (SELECT COALESCE(SUM(principal_amount), 0) FROM loans
         WHERE release_date IS NOT NULL AND status <> 'cancelled') AS loans_released,
       (SELECT COALESCE(SUM(${LOAN_BALANCE}), 0) FROM loans l WHERE l.status IN ${ACTIVE_LOAN}) AS outstanding_loans,
       (SELECT COALESCE(SUM(amount), 0) FROM loan_payments WHERE is_void = FALSE) AS repayments_collected,
       (SELECT COALESCE(SUM(CASE WHEN direction = 'in' THEN amount ELSE -amount END), 0)
          FROM cash_transactions) AS cash_balance,
       (SELECT COUNT(*)::int FROM members WHERE status = 'active' AND deleted_at IS NULL) AS active_members,
       (SELECT COALESCE(SUM(amount), 0) FROM contribution_payments
         WHERE is_void = FALSE AND payment_date BETWEEN $1 AND $2) AS contributions_this_month,
       (SELECT COALESCE(SUM(principal_amount), 0) FROM loans
         WHERE status <> 'cancelled' AND release_date BETWEEN $1 AND $2) AS loans_released_this_month,
       (SELECT COUNT(*)::int FROM contributions c JOIN contribution_periods p ON p.id = c.contribution_period_id
         WHERE c.status = 'no_contribution' AND p.cutoff_date BETWEEN $1 AND $2) AS no_contribution_this_month,
       (SELECT COUNT(*)::int FROM contributions c JOIN contribution_periods p ON p.id = c.contribution_period_id
         WHERE c.status = 'partial' AND p.cutoff_date BETWEEN $1 AND $2) AS partial_this_month,
       (SELECT COUNT(*)::int FROM contributions WHERE status = 'no_contribution') AS no_contribution_total,
       (SELECT COUNT(*)::int FROM contributions WHERE status = 'partial') AS partial_total,
       (SELECT COUNT(*)::int FROM loans WHERE status = 'overdue') AS overdue_loans,
       (SELECT COUNT(*)::int FROM loans WHERE status IN ${ACTIVE_LOAN}) AS active_loans,
       (SELECT COUNT(*)::int FROM loan_applications WHERE status = 'submitted') AS applications_waiting,
       (SELECT COUNT(*)::int FROM loans WHERE status = 'pending') AS loans_awaiting_approval,
       (SELECT setting_value = 'true' FROM system_settings WHERE setting_key = 'loan_approval_required') AS loan_approval_required`,
    [monthStart, monthEnd]
  );
  return rows[0];
}

// 12 months ending with the current month, including months with nothing (0).
const MONTHS_CTE = `
  months AS (
    SELECT to_char(m, 'YYYY-MM') AS month
      FROM generate_series(date_trunc('month', $1::date) - INTERVAL '11 months',
                           date_trunc('month', $1::date), INTERVAL '1 month') AS m
  )
`;

async function monthlyTrends(today) {
  const { rows } = await pool.query(
    `WITH ${MONTHS_CTE},
     contrib AS (
       SELECT to_char(payment_date, 'YYYY-MM') AS month, SUM(amount) AS total
         FROM contribution_payments WHERE is_void = FALSE GROUP BY 1
     ),
     releases AS (
       SELECT to_char(release_date, 'YYYY-MM') AS month, SUM(principal_amount) AS total
         FROM loans WHERE release_date IS NOT NULL AND status <> 'cancelled' GROUP BY 1
     ),
     repay AS (
       SELECT to_char(payment_date, 'YYYY-MM') AS month, SUM(amount) AS total
         FROM loan_payments WHERE is_void = FALSE GROUP BY 1
     )
     SELECT months.month,
            COALESCE(contrib.total, 0) AS contributions,
            COALESCE(releases.total, 0) AS loan_releases,
            COALESCE(repay.total, 0) AS loan_repayments
       FROM months
       LEFT JOIN contrib ON contrib.month = months.month
       LEFT JOIN releases ON releases.month = months.month
       LEFT JOIN repay ON repay.month = months.month
      ORDER BY months.month`,
    [today]
  );
  return rows;
}

// Expected vs actual for the latest 12 cutoffs (optionally one member only).
async function collectionPerformance(today, memberId = null) {
  const { rows } = await pool.query(
    `SELECT * FROM (
       SELECT p.id, p.cutoff_date, p.cutoff_number,
              COALESCE(SUM(c.expected_amount), 0) AS expected,
              COALESCE(SUM(c.actual_amount), 0) AS actual
         FROM contribution_periods p
         JOIN contributions c ON c.contribution_period_id = p.id
        WHERE p.cutoff_date <= (date_trunc('month', $1::date) + INTERVAL '1 month - 1 day')::date
          AND ($2::bigint IS NULL OR c.member_id = $2)
        GROUP BY p.id
        ORDER BY p.cutoff_date DESC
        LIMIT 12
     ) t ORDER BY cutoff_date`,
    [today, memberId]
  );
  return rows;
}

// Contribution status counts for cutoffs in the last 12 months (optionally one member).
async function contributionStatusBreakdown(today, memberId = null) {
  const { rows } = await pool.query(
    `SELECT c.status, COUNT(*)::int AS count
       FROM contributions c
       JOIN contribution_periods p ON p.id = c.contribution_period_id
      WHERE p.cutoff_date >= (date_trunc('month', $1::date) - INTERVAL '11 months')::date
        AND ($2::bigint IS NULL OR c.member_id = $2)
      GROUP BY c.status`,
    [today, memberId]
  );
  return rows;
}

async function loanStatusBreakdown() {
  const { rows } = await pool.query('SELECT status, COUNT(*)::int AS count FROM loans GROUP BY status');
  return rows;
}

async function recentActivity() {
  const limit = 6;
  const [members, contributions, releases, repayments, corrections] = await Promise.all([
    pool.query(
      `SELECT id, member_number, first_name, last_name, date_registered, created_at
         FROM members WHERE deleted_at IS NULL ORDER BY created_at DESC, id DESC LIMIT $1`,
      [limit]
    ),
    pool.query(
      `SELECT cp.id, cp.contribution_id, cp.amount, cp.payment_date, cp.created_at,
              m.member_number, m.first_name, m.last_name, p.cutoff_date
         FROM contribution_payments cp
         JOIN contributions c ON c.id = cp.contribution_id
         JOIN members m ON m.id = c.member_id
         JOIN contribution_periods p ON p.id = c.contribution_period_id
        WHERE cp.is_void = FALSE
        ORDER BY cp.created_at DESC, cp.id DESC LIMIT $1`,
      [limit]
    ),
    pool.query(
      `SELECT l.id, l.loan_reference, l.principal_amount, l.release_date, l.released_at AS created_at,
              m.member_number, m.first_name, m.last_name
         FROM loans l JOIN members m ON m.id = l.member_id
        WHERE l.release_date IS NOT NULL AND l.status <> 'cancelled'
        ORDER BY l.released_at DESC, l.id DESC LIMIT $1`,
      [limit]
    ),
    pool.query(
      `SELECT lp.id, lp.loan_id, lp.amount, lp.payment_date, lp.created_at, l.loan_reference,
              m.member_number, m.first_name, m.last_name
         FROM loan_payments lp JOIN loans l ON l.id = lp.loan_id JOIN members m ON m.id = l.member_id
        WHERE lp.is_void = FALSE
        ORDER BY lp.created_at DESC, lp.id DESC LIMIT $1`,
      [limit]
    ),
    // Voided payments, voided adjustments, cancelled loans and voided cash entries, newest first.
    pool.query(
      `SELECT * FROM (
         SELECT 'contribution_payment' AS kind, cp.id, cp.contribution_id AS link_id, cp.amount,
                cp.voided_at AS at, cp.void_reason AS reason, u.username AS by_username,
                m.member_number, m.first_name, m.last_name, NULL::text AS loan_reference
           FROM contribution_payments cp
           JOIN contributions c ON c.id = cp.contribution_id JOIN members m ON m.id = c.member_id
           LEFT JOIN users u ON u.id = cp.voided_by
          WHERE cp.is_void
         UNION ALL
         SELECT 'loan_payment', lp.id, lp.loan_id, lp.amount, lp.voided_at, lp.void_reason, u.username,
                m.member_number, m.first_name, m.last_name, l.loan_reference
           FROM loan_payments lp JOIN loans l ON l.id = lp.loan_id JOIN members m ON m.id = l.member_id
           LEFT JOIN users u ON u.id = lp.voided_by
          WHERE lp.is_void
         UNION ALL
         SELECT 'loan_adjustment', a.id, a.loan_id, a.amount, a.voided_at, a.void_reason, u.username,
                m.member_number, m.first_name, m.last_name, l.loan_reference
           FROM loan_adjustments a JOIN loans l ON l.id = a.loan_id JOIN members m ON m.id = l.member_id
           LEFT JOIN users u ON u.id = a.voided_by
          WHERE a.is_void
         UNION ALL
         SELECT 'loan_cancelled', l.id, l.id, l.principal_amount, l.cancelled_at, l.cancel_reason, u.username,
                m.member_number, m.first_name, m.last_name, l.loan_reference
           FROM loans l JOIN members m ON m.id = l.member_id
           LEFT JOIN users u ON u.id = l.cancelled_by
          WHERE l.status = 'cancelled'
         UNION ALL
         SELECT 'cash_entry', e.id, e.id, e.amount, e.voided_at, e.void_reason, u.username,
                NULL, NULL, NULL, NULL
           FROM manual_cash_entries e LEFT JOIN users u ON u.id = e.voided_by
          WHERE e.is_void
       ) x ORDER BY at DESC NULLS LAST LIMIT $1`,
      [limit]
    ),
  ]);
  return {
    newMembers: members.rows,
    contributions: contributions.rows,
    loanReleases: releases.rows,
    loanRepayments: repayments.rows,
    corrections: corrections.rows,
  };
}

// ---- member dashboard ----

async function memberCards(memberId, { monthStart, monthEnd }) {
  const { rows } = await pool.query(
    `SELECT
       (SELECT COALESCE(SUM(cp.amount), 0) FROM contribution_payments cp
          JOIN contributions c ON c.id = cp.contribution_id
         WHERE c.member_id = $1 AND cp.is_void = FALSE) AS total_contributed,
       (SELECT COALESCE(SUM(cp.amount), 0) FROM contribution_payments cp
          JOIN contributions c ON c.id = cp.contribution_id
         WHERE c.member_id = $1 AND cp.is_void = FALSE AND cp.payment_date BETWEEN $2 AND $3) AS contributed_this_month,
       (SELECT COUNT(*)::int FROM contributions WHERE member_id = $1 AND status = 'no_contribution') AS missed_cutoffs,
       (SELECT COUNT(*)::int FROM contributions WHERE member_id = $1 AND status = 'partial') AS partial_cutoffs,
       (SELECT COALESCE(SUM(principal_amount), 0) FROM loans
         WHERE member_id = $1 AND release_date IS NOT NULL AND status <> 'cancelled') AS total_loan_received,
       (SELECT COALESCE(SUM(lp.amount), 0) FROM loan_payments lp JOIN loans l ON l.id = lp.loan_id
         WHERE l.member_id = $1 AND lp.is_void = FALSE) AS total_loan_paid,
       (SELECT COALESCE(SUM(${LOAN_BALANCE}), 0) FROM loans l
         WHERE l.member_id = $1 AND l.status IN ${ACTIVE_LOAN}) AS outstanding_balance,
       (SELECT COUNT(*)::int FROM loans WHERE member_id = $1 AND status IN ${ACTIVE_LOAN}) AS active_loans,
       (SELECT COUNT(*)::int FROM loans WHERE member_id = $1 AND status = 'overdue') AS overdue_loans`,
    [memberId, monthStart, monthEnd]
  );
  return rows[0];
}

// Contributions paid per month (by payment date) for one member, last 12 months.
async function memberMonthlyContributions(memberId, today) {
  const { rows } = await pool.query(
    `WITH ${MONTHS_CTE},
     paid AS (
       SELECT to_char(cp.payment_date, 'YYYY-MM') AS month, SUM(cp.amount) AS total
         FROM contribution_payments cp JOIN contributions c ON c.id = cp.contribution_id
        WHERE c.member_id = $2 AND cp.is_void = FALSE GROUP BY 1
     ),
     expected AS (
       SELECT to_char(p.cutoff_date, 'YYYY-MM') AS month, SUM(c.expected_amount) AS expected,
              SUM(c.actual_amount) AS actual
         FROM contributions c JOIN contribution_periods p ON p.id = c.contribution_period_id
        WHERE c.member_id = $2 GROUP BY 1
     )
     SELECT months.month, COALESCE(paid.total, 0) AS paid,
            COALESCE(expected.expected, 0) AS expected, COALESCE(expected.actual, 0) AS actual
       FROM months
       LEFT JOIN paid ON paid.month = months.month
       LEFT JOIN expected ON expected.month = months.month
      ORDER BY months.month`,
    [today, memberId]
  );
  return rows;
}

// Total loan balance at the end of each of the last 12 months (from today's records:
// voided payments are left out, cancelled loans are left out).
async function memberLoanBalanceHistory(memberId, today) {
  const { rows } = await pool.query(
    `WITH ${MONTHS_CTE},
     ends AS (
       SELECT month, LEAST((to_date(month, 'YYYY-MM') + INTERVAL '1 month - 1 day')::date, $1::date) AS end_date
         FROM months
     )
     SELECT ends.month,
            COALESCE((
              SELECT SUM(GREATEST(
                l.total_payable
                - COALESCE((SELECT SUM(amount) FROM loan_payments
                             WHERE loan_id = l.id AND is_void = FALSE AND payment_date <= ends.end_date), 0)
                - COALESCE((SELECT SUM(amount) FROM loan_adjustments
                             WHERE loan_id = l.id AND is_void = FALSE
                               AND (created_at AT TIME ZONE 'Asia/Manila')::date <= ends.end_date), 0), 0))
                FROM loans l
               WHERE l.member_id = $2 AND l.status <> 'cancelled'
                 AND l.release_date IS NOT NULL AND l.release_date <= ends.end_date
            ), 0) AS balance
       FROM ends ORDER BY ends.month`,
    [today, memberId]
  );
  return rows;
}

// Everything the member must pay by one due date. On 30 November that is three cutoffs
// (November's second and both of December's).
async function memberCutoffOn(memberId, dueDate) {
  const { rows } = await pool.query(
    `SELECT COUNT(*)::int AS cutoffs, SUM(c.expected_amount) AS expected_amount,
            SUM(c.actual_amount) AS actual_amount,
            CASE WHEN COUNT(*) = 1 THEN MIN(c.status)
                 WHEN SUM(c.actual_amount) >= SUM(c.expected_amount) THEN 'paid'
                 WHEN SUM(c.actual_amount) > 0 THEN 'partial'
                 WHEN BOOL_AND(c.status = 'no_contribution') THEN 'no_contribution'
                 ELSE 'pending' END AS status
       FROM contributions c JOIN contribution_periods p ON p.id = c.contribution_period_id
      WHERE c.member_id = $1 AND p.due_date = $2`,
    [memberId, dueDate]
  );
  return rows[0].cutoffs > 0 ? rows[0] : null;
}

async function memberActiveLoanIds(memberId) {
  const { rows } = await pool.query(
    `SELECT id FROM loans WHERE member_id = $1 AND status IN ${ACTIVE_LOAN} ORDER BY id`,
    [memberId]
  );
  return rows.map((r) => r.id);
}

module.exports = {
  staffCards,
  monthlyTrends,
  collectionPerformance,
  contributionStatusBreakdown,
  loanStatusBreakdown,
  recentActivity,
  memberCards,
  memberMonthlyContributions,
  memberLoanBalanceHistory,
  memberCutoffOn,
  memberActiveLoanIds,
};
