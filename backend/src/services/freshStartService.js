// Fresh Start (Admin only): wipes the money records so the system can start from scratch.
//
// Kept:    every login (Admin, Moderator, member), member profiles and Heads, all settings,
//          receipt / voucher / loan / member numbering (new numbers continue after the last one).
// Deleted: contributions and their payments, cutoffs, loans with their payments, adjustments,
//          instalments and applications, the cash ledger and manual cash entries, receipt
//          records, year-end payouts and closed cycles; optionally the audit logs.
//
// Everything happens in one transaction: if anything fails, nothing is deleted. TRUNCATE is
// used because receipts, instalments and audit logs refuse row-by-row deletes (on purpose).
const AppError = require('../utils/AppError');
const { withTransaction } = require('../utils/transaction');
const { comparePassword } = require('../utils/password');
const userModel = require('../models/userModel');
const { logAudit } = require('./auditService');
const { pool } = require('../config/db');

const PHRASE = 'FRESH START';

// Display order: [table, label]
const TABLES = [
  ['contributions', 'Contribution records'],
  ['contribution_payments', 'Contribution payments'],
  ['contribution_advances', 'Advance payments'],
  ['contribution_periods', 'Cutoffs'],
  ['loans', 'Loans'],
  ['loan_payments', 'Loan payments'],
  ['loan_adjustments', 'Loan adjustments'],
  ['loan_installments', 'Loan instalments'],
  ['loan_applications', 'Loan applications'],
  ['manual_cash_entries', 'Manual cash entries'],
  ['cash_transactions', 'Cash ledger rows'],
  ['receipts', 'Receipt records'],
  ['cycle_payouts', 'Year-end payouts'],
  ['cycles', 'Closed cycles'],
];

async function countRows(client) {
  const sql = [...TABLES, ['audit_logs']].map(([t]) => `(SELECT COUNT(*)::int FROM ${t}) AS ${t}`).join(', ');
  const { rows } = await client.query(`SELECT ${sql}`);
  return rows[0];
}

// What a Fresh Start would delete, and what it keeps.
async function preview() {
  const counts = await countRows(pool);
  const { rows } = await pool.query(
    `SELECT (SELECT COUNT(*)::int FROM users) AS users, (SELECT COUNT(*)::int FROM members WHERE deleted_at IS NULL) AS members`
  );
  return {
    phrase: PHRASE,
    deletes: TABLES.map(([table, label]) => ({ table, label, count: counts[table] })),
    audit_logs: counts.audit_logs,
    keeps: rows[0],
  };
}

async function run({ phrase, password, clearAuditLogs }, actor, ip) {
  if (phrase !== PHRASE) {
    throw new AppError(`Type ${PHRASE} exactly to confirm.`, 400, 'WRONG_PHRASE');
  }
  const user = await userModel.findById(actor.id);
  // Not 401: a wrong password here must not log the Admin out.
  if (!user || user.role !== 'admin' || !(await comparePassword(String(password || ''), user.password_hash))) {
    throw new AppError('Your password is not correct. Nothing was deleted.', 400, 'WRONG_PASSWORD');
  }

  const deleted = await withTransaction(async (client) => {
    // Wait for contribution generation, cash-out checks and cycle closing to finish first.
    await client.query('SELECT pg_advisory_xact_lock(412001), pg_advisory_xact_lock(412002), pg_advisory_xact_lock(412003)');
    const before = await countRows(client);
    const tables = TABLES.map(([t]) => t);
    if (clearAuditLogs) tables.push('audit_logs');
    // No CASCADE: if any other table still pointed at these rows, the whole reset stops.
    await client.query(`TRUNCATE ${tables.join(', ')}`);
    const counts = Object.fromEntries(tables.map((t) => [t, before[t]]));
    // Always recorded, even when the old audit logs were just cleared.
    await logAudit(
      {
        userId: actor.id,
        action: 'fresh_start',
        module: 'system',
        newValues: { deleted: counts, audit_logs_cleared: !!clearAuditLogs },
        reason: 'Fresh Start: all money records deleted; logins, members and settings kept',
        ip,
      },
      client
    );
    return counts;
  });
  return {
    message: `Fresh Start done. ${Object.values(deleted).reduce((a, b) => a + b, 0)} record(s) deleted. Logins, members and settings were kept.`,
    deleted,
    audit_logs_cleared: !!clearAuditLogs,
  };
}

module.exports = { PHRASE, TABLES, preview, run };
