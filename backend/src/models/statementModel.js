// Read-only queries for a member's statement of account.
const { pool } = require('../config/db');
const { contributionReceiptOn } = require('./receiptModel');

// Contribution payments made in the date range (voided ones too, so they can be shown).
async function contributionPayments(memberId, from, to) {
  const { rows } = await pool.query(
    `SELECT cp.id, cp.payment_date, cp.amount, cp.payment_method, cp.reference_number, cp.is_void,
            p.cutoff_date, rc.receipt_number
       FROM contribution_payments cp
       JOIN contributions c ON c.id = cp.contribution_id
       JOIN contribution_periods p ON p.id = c.contribution_period_id
       LEFT JOIN receipts rc ON ${contributionReceiptOn('rc', 'cp')}
      WHERE c.member_id = $1 AND cp.payment_date BETWEEN $2 AND $3
      ORDER BY cp.payment_date, cp.created_at, cp.id`,
    [memberId, from, to]
  );
  return rows;
}

// Cutoffs that fell due in the date range, with what was paid for them up to the end date.
async function cutoffs(memberId, from, to) {
  const { rows } = await pool.query(
    `SELECT c.id, p.cutoff_date, c.expected_amount, c.status,
            (SELECT COALESCE(SUM(x.amount), 0) FROM contribution_payments x
              WHERE x.contribution_id = c.id AND x.is_void = FALSE AND x.payment_date <= $3) AS paid
       FROM contributions c
       JOIN contribution_periods p ON p.id = c.contribution_period_id
      WHERE c.member_id = $1 AND p.cutoff_date BETWEEN $2 AND $3
      ORDER BY p.cutoff_date`,
    [memberId, from, to]
  );
  return rows;
}

// Released loans (not cancelled) that were released on or before the end date.
async function loans(memberId, to) {
  const { rows } = await pool.query(
    `SELECT id, loan_reference, principal_amount, interest_amount, total_payable, release_date, status
       FROM loans
      WHERE member_id = $1 AND release_date IS NOT NULL AND release_date <= $2
        AND status <> 'cancelled' AND deleted_at IS NULL
      ORDER BY release_date, id`,
    [memberId, to]
  );
  return rows;
}

// Every payment and adjustment of these loans up to the end date, oldest first.
// Adjustments are dated by the day they were made (Philippine time).
async function loanEvents(loanIds, to) {
  if (!loanIds.length) return [];
  const { rows } = await pool.query(
    `SELECT * FROM (
       SELECT 'payment' AS kind, lp.loan_id, lp.id, lp.payment_date AS event_date, lp.amount,
              lp.is_void, lp.payment_method, NULL::text AS reason, rc.receipt_number, lp.created_at
         FROM loan_payments lp
         LEFT JOIN receipts rc ON rc.source_table = 'loan_payments' AND rc.payment_id = lp.id
        WHERE lp.loan_id = ANY($1::bigint[])
       UNION ALL
       SELECT 'adjustment', a.loan_id, a.id, (a.created_at AT TIME ZONE 'Asia/Manila')::date, a.amount,
              a.is_void, NULL, a.reason, NULL, a.created_at
         FROM loan_adjustments a
        WHERE a.loan_id = ANY($1::bigint[])
     ) e
     WHERE e.event_date <= $2
     ORDER BY e.loan_id, e.event_date, e.created_at, e.id`,
    [loanIds, to]
  );
  return rows;
}

module.exports = { contributionPayments, cutoffs, loans, loanEvents };
