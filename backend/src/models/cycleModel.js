const { pool } = require('../config/db');

const run = (client) => client || pool;

// Remaining balance of a loan = total payable - valid payments - valid adjustments
// (a positive adjustment lowers it, a negative one raises it).
const LOAN_BALANCE = `
  GREATEST(l.total_payable
   - COALESCE((SELECT SUM(amount) FROM loan_payments WHERE loan_id = l.id AND is_void = FALSE), 0)
   - COALESCE((SELECT SUM(amount) FROM loan_adjustments WHERE loan_id = l.id AND is_void = FALSE), 0), 0)
`;
const OPEN_LOAN = "('released', 'partially_paid', 'overdue')";

// Loans that belong to a cycle: released from $2 (16 December of the year before) up to
// 15 December of the cycle year (not cancelled). $2 is NULL for the first cycle, which also
// takes every loan released before it (there is no earlier cycle to count them in).
const CYCLE_LOANS = `
  FROM loans l
 WHERE l.release_date IS NOT NULL AND l.status <> 'cancelled'
   AND ($2::date IS NULL OR l.release_date >= $2::date)
   AND l.release_date <= make_date($1::int, 12, 15)
`;

// The cycle's loan figures, contribution total and cash on hand, all in one query.
async function figures(cycleYear, loansFrom, client) {
  const { rows } = await run(client).query(
    `SELECT
       (SELECT COUNT(*)::int ${CYCLE_LOANS}) AS loans_count,
       (SELECT COALESCE(SUM(l.principal_amount), 0) ${CYCLE_LOANS}) AS total_loans,
       (SELECT COALESCE(SUM(l.interest_amount), 0) ${CYCLE_LOANS}) AS total_interest,
       (SELECT COALESCE(SUM(${LOAN_BALANCE}), 0) ${CYCLE_LOANS}) AS loan_balance,
       (SELECT COALESCE(SUM(lp.amount), 0) FROM loan_payments lp
         WHERE lp.is_void = FALSE AND lp.loan_id IN (SELECT l.id ${CYCLE_LOANS})) AS loans_paid,
       (SELECT COALESCE(SUM(cp.amount), 0) FROM contribution_payments cp
          JOIN contributions c ON c.id = cp.contribution_id
          JOIN contribution_periods p ON p.id = c.contribution_period_id
         WHERE cp.is_void = FALSE AND p.year = $1) AS total_contributions,
       (SELECT COALESCE(SUM(CASE WHEN direction = 'in' THEN amount ELSE -amount END), 0)
          FROM cash_transactions) AS cash_on_hand`,
    [cycleYear, loansFrom]
  );
  return rows[0];
}

// One row per member who has contribution records in the cycle:
//   heads        = Heads on their last cutoff of the cycle
//   contributed  = valid payments for the cycle's cutoffs
//   loan_balance = what they still owe on ALL their released loans (any cycle)
async function memberRows(cycleYear, client, { memberId = null } = {}) {
  const { rows } = await run(client).query(
    `WITH cyc AS (
       SELECT c.member_id, c.id AS contribution_id, c.number_of_heads_snapshot, p.cutoff_date
         FROM contributions c JOIN contribution_periods p ON p.id = c.contribution_period_id
        WHERE p.year = $1 AND ($2::bigint IS NULL OR c.member_id = $2)
     ),
     last_heads AS (
       SELECT DISTINCT ON (member_id) member_id, number_of_heads_snapshot AS heads
         FROM cyc ORDER BY member_id, cutoff_date DESC
     ),
     paid AS (
       SELECT cyc.member_id, SUM(cp.amount) AS contributed
         FROM cyc JOIN contribution_payments cp ON cp.contribution_id = cyc.contribution_id AND cp.is_void = FALSE
        GROUP BY cyc.member_id
     )
     SELECT m.id AS member_id, m.member_number, m.first_name, m.middle_name, m.last_name,
            lh.heads, COALESCE(paid.contributed, 0) AS contributed,
            COALESCE((SELECT SUM(${LOAN_BALANCE}) FROM loans l
                       WHERE l.member_id = m.id AND l.status IN ${OPEN_LOAN}), 0) AS loan_balance
       FROM last_heads lh
       JOIN members m ON m.id = lh.member_id
       LEFT JOIN paid ON paid.member_id = lh.member_id
      ORDER BY m.member_number`,
    [cycleYear, memberId]
  );
  return rows;
}

// Total Heads of the cycle: each member's Heads on their last cutoff of the cycle.
async function totalHeads(cycleYear) {
  const { rows } = await pool.query(
    `SELECT COALESCE(SUM(heads), 0)::int AS heads FROM (
       SELECT DISTINCT ON (c.member_id) c.number_of_heads_snapshot AS heads
         FROM contributions c JOIN contribution_periods p ON p.id = c.contribution_period_id
        WHERE p.year = $1 ORDER BY c.member_id, p.cutoff_date DESC) last`,
    [cycleYear]
  );
  return rows[0].heads;
}

async function findCycle(cycleYear, client) {
  const { rows } = await run(client).query(
    `SELECT cy.*, u.username AS closed_by_username
       FROM cycles cy JOIN users u ON u.id = cy.closed_by
      WHERE cy.cycle_year = $1`,
    [cycleYear]
  );
  return rows[0] || null;
}

async function closedYears(client) {
  const { rows } = await run(client).query('SELECT cycle_year FROM cycles ORDER BY cycle_year');
  return rows.map((r) => r.cycle_year);
}

async function isClosed(client, cycleYear) {
  const { rows } = await client.query('SELECT 1 FROM cycles WHERE cycle_year = $1', [cycleYear]);
  return rows.length > 0;
}

async function insertCycle(client, c) {
  await client.query(
    `INSERT INTO cycles (cycle_year, start_date, end_date, total_contributions, total_interest, total_heads,
                         dividend_per_head, total_deductions, total_net_payout, closed_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
    [c.cycleYear, c.start, c.end, c.totalContributions, c.totalInterest, c.totalHeads,
      c.dividendPerHead, c.totalDeductions, c.totalNetPayout, c.closedBy]
  );
}

// Takes the next voucher number for a year (the counter row stays locked until the
// transaction ends, so numbers never repeat or skip).
async function nextVoucherNumber(client, year) {
  const { rows } = await client.query(
    `INSERT INTO payout_voucher_counters (voucher_year, last_number) VALUES ($1, 1)
     ON CONFLICT (voucher_year) DO UPDATE SET last_number = payout_voucher_counters.last_number + 1
     RETURNING last_number`,
    [year]
  );
  return `PV-${year}-${String(rows[0].last_number).padStart(6, '0')}`;
}

async function insertPayout(client, p) {
  const { rows } = await client.query(
    `INSERT INTO cycle_payouts (cycle_year, member_id, voucher_number, number_of_heads, contributed,
                                interest_share, loan_balance, loan_deduction, net_payout, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
    [p.cycleYear, p.memberId, p.voucherNumber, p.heads, p.contributed, p.interestShare,
      p.loanBalance, p.loanDeduction, p.netPayout, p.createdBy]
  );
  return rows[0].id;
}

const PAYOUT_SELECT = `
  SELECT cpo.*, m.member_number, m.first_name, m.middle_name, m.last_name,
         u.username AS created_by_username, vu.username AS voided_by_username,
         cy.closed_at, cy.dividend_per_head, cy.total_heads, cy.total_interest
    FROM cycle_payouts cpo
    JOIN members m ON m.id = cpo.member_id
    JOIN cycles cy ON cy.cycle_year = cpo.cycle_year
    JOIN users u ON u.id = cpo.created_by
    LEFT JOIN users vu ON vu.id = cpo.voided_by
`;

async function listPayouts(cycleYear) {
  const { rows } = await pool.query(`${PAYOUT_SELECT} WHERE cpo.cycle_year = $1 ORDER BY m.member_number`, [cycleYear]);
  return rows;
}

// memberId limits the search to one member's payouts (members only see their own).
async function findPayout(id, { memberId = null } = {}, client = null) {
  const { rows } = await run(client).query(
    `${PAYOUT_SELECT} WHERE cpo.id = $1 AND ($2::bigint IS NULL OR cpo.member_id = $2)`,
    [id, memberId]
  );
  return rows[0] || null;
}

async function lockPayout(client, id) {
  const { rows } = await client.query('SELECT * FROM cycle_payouts WHERE id = $1 FOR UPDATE', [id]);
  return rows[0] || null;
}

async function voidPayout(client, id, { voidedBy, reason }) {
  await client.query(
    `UPDATE cycle_payouts SET is_void = TRUE, voided_at = NOW(), voided_by = $1, void_reason = $2 WHERE id = $3`,
    [voidedBy, reason, id]
  );
}

// The member's open loans, oldest first, locked for the settlement.
async function lockOpenLoansForMembers(client, memberIds) {
  if (!memberIds.length) return [];
  const { rows } = await client.query(
    `SELECT * FROM loans WHERE member_id = ANY($1::bigint[]) AND status IN ${OPEN_LOAN}
      ORDER BY id FOR UPDATE`,
    [memberIds]
  );
  return rows;
}

// Loan payments made by a year-end settlement. Their reference is "<voucher>/<loan reference>",
// so they can be listed on the voucher.
async function deductionsForPayout(voucherNumber) {
  const { rows } = await pool.query(
    `SELECT lp.id, lp.amount, l.loan_reference, rc.receipt_number
       FROM loan_payments lp
       JOIN loans l ON l.id = lp.loan_id
       LEFT JOIN receipts rc ON rc.source_table = 'loan_payments' AND rc.payment_id = lp.id
      WHERE lp.payment_method = 'payout_deduction' AND lp.reference_number LIKE $1
      ORDER BY lp.id`,
    [`${voucherNumber}/%`]
  );
  return rows;
}

module.exports = {
  figures,
  memberRows,
  totalHeads,
  findCycle,
  closedYears,
  isClosed,
  insertCycle,
  nextVoucherNumber,
  insertPayout,
  listPayouts,
  findPayout,
  lockPayout,
  voidPayout,
  lockOpenLoansForMembers,
  deductionsForPayout,
};
