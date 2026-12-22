const { pool } = require('../config/db');

// The receipt (r) of a contribution payment (cp). Since Phase 20 the cutoff payments of one advance
// share the advance's receipt; older ones have their own.
const contributionReceiptOn = (r, cp) => `((${r}.source_table = 'contribution_payments' AND ${r}.payment_id = ${cp}.id)
         OR (${r}.source_table = 'contribution_advances' AND ${r}.payment_id = ${cp}.advance_id))`;

const FROM = {
  contribution: `contribution_payments pay JOIN receipts r ON ${contributionReceiptOn('r', 'pay')}`,
  loan: "loan_payments pay JOIN receipts r ON r.source_table = 'loan_payments' AND r.payment_id = pay.id",
};

// An advance payment with every cutoff it covers.
async function findAdvance(advanceId) {
  const { rows: [advance] } = await pool.query(
    `SELECT a.amount, a.payment_date, a.payment_method, a.reference_number, a.remarks,
            u.username AS recorded_by_username
       FROM contribution_advances a JOIN users u ON u.id = a.recorded_by
      WHERE a.id = $1`,
    [advanceId]
  );
  const { rows: cutoffs } = await pool.query(
    `SELECT cp.amount, cp.is_void, cp.voided_at, cp.void_reason, vu.username AS voided_by_username,
            p.cutoff_date, c.expected_amount,
            (SELECT COALESCE(SUM(x.amount), 0) FROM contribution_payments x
              WHERE x.contribution_id = cp.contribution_id AND x.is_void = FALSE
                AND (x.created_at, x.id) <= (cp.created_at, cp.id)) AS paid_to_date
       FROM contribution_payments cp
       JOIN contributions c ON c.id = cp.contribution_id
       JOIN contribution_periods p ON p.id = c.contribution_period_id
       LEFT JOIN users vu ON vu.id = cp.voided_by
      WHERE cp.advance_id = $1
      ORDER BY p.cutoff_date`,
    [advanceId]
  );
  // The whole receipt is void only when every cutoff is; the last void is the one printed.
  const lastVoid = cutoffs.every((c) => c.is_void)
    ? cutoffs.reduce((a, b) => (b.voided_at > a.voided_at ? b : a)) : null;
  return {
    ...advance,
    is_void: Boolean(lastVoid),
    voided_at: lastVoid?.voided_at,
    voided_by_username: lastVoid?.voided_by_username,
    void_reason: lastVoid?.void_reason,
    cutoffs,
  };
}

// Everything printed on one receipt. `memberId` (optional) limits the search to that member's
// own payments, so a member can never open someone else's receipt.
async function findForPayment(kind, paymentId, { memberId = null } = {}) {
  const params = [paymentId];
  let memberClause = '';
  if (memberId) {
    params.push(memberId);
    memberClause = 'AND r.member_id = $2';
  }
  const { rows } = await pool.query(
    `SELECT r.id AS receipt_id, r.receipt_number, r.source_table, r.payment_id, r.member_id,
            r.amount, r.issued_at,
            m.member_number, m.first_name, m.middle_name, m.last_name
       FROM ${FROM[kind]}
       JOIN members m ON m.id = r.member_id
      WHERE pay.id = $1 ${memberClause}`,
    params
  );
  const receipt = rows[0];
  if (!receipt) return null;

  if (receipt.source_table === 'contribution_advances') {
    return { ...receipt, kind: 'advance', payment: await findAdvance(receipt.payment_id) };
  }
  if (kind === 'contribution') {
    const { rows: p } = await pool.query(
      `SELECT cp.amount, cp.payment_date, cp.payment_method, cp.reference_number, cp.remarks,
              cp.is_void, cp.voided_at, cp.void_reason, cp.created_at,
              u.username AS recorded_by_username, vu.username AS voided_by_username,
              p.year, p.month, p.cutoff_number, p.cutoff_date,
              c.expected_amount, c.number_of_heads_snapshot,
              (SELECT COALESCE(SUM(x.amount), 0) FROM contribution_payments x
                WHERE x.contribution_id = cp.contribution_id AND x.is_void = FALSE
                  AND (x.created_at, x.id) <= (cp.created_at, cp.id)) AS paid_to_date
         FROM contribution_payments cp
         JOIN contributions c ON c.id = cp.contribution_id
         JOIN contribution_periods p ON p.id = c.contribution_period_id
         JOIN users u ON u.id = cp.recorded_by
         LEFT JOIN users vu ON vu.id = cp.voided_by
        WHERE cp.id = $1`,
      [paymentId]
    );
    return { ...receipt, kind, payment: p[0] };
  }

  const { rows: p } = await pool.query(
    `SELECT lp.amount, lp.payment_date, lp.payment_method, lp.reference_number, lp.remarks,
            lp.is_void, lp.voided_at, lp.void_reason, lp.created_at,
            u.username AS recorded_by_username, vu.username AS voided_by_username,
            l.loan_reference, l.principal_amount, l.total_payable, l.release_date,
            -- Balance right after this payment: what was owed, minus valid payments up to and
            -- including this one, minus/plus valid adjustments made before it.
            l.total_payable
              - (SELECT COALESCE(SUM(x.amount), 0) FROM loan_payments x
                  WHERE x.loan_id = lp.loan_id AND x.is_void = FALSE
                    AND (x.created_at, x.id) <= (lp.created_at, lp.id))
              - (SELECT COALESCE(SUM(a.amount), 0) FROM loan_adjustments a
                  WHERE a.loan_id = lp.loan_id AND a.is_void = FALSE AND a.created_at <= lp.created_at)
              AS balance_after
       FROM loan_payments lp
       JOIN loans l ON l.id = lp.loan_id
       JOIN users u ON u.id = lp.recorded_by
       LEFT JOIN users vu ON vu.id = lp.voided_by
      WHERE lp.id = $1`,
    [paymentId]
  );
  return { ...receipt, kind, payment: p[0] };
}

module.exports = { findForPayment, contributionReceiptOn };
