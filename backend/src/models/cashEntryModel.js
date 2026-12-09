const { pool } = require('../config/db');

const SELECT = `
  e.id, e.direction, e.amount, e.entry_date, e.reason, e.is_void, e.voided_at, e.void_reason,
  e.created_at, u.username AS recorded_by_username, vu.username AS voided_by_username
`;
const FROM = `
  FROM manual_cash_entries e
  JOIN users u ON u.id = e.recorded_by
  LEFT JOIN users vu ON vu.id = e.voided_by
`;

async function insert(client, e) {
  const { rows } = await client.query(
    `INSERT INTO manual_cash_entries (direction, amount, entry_date, reason, recorded_by)
     VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [e.direction, e.amount, e.entryDate, e.reason, e.recordedBy]
  );
  return rows[0].id;
}

async function lockById(client, id) {
  const { rows } = await client.query('SELECT * FROM manual_cash_entries WHERE id = $1 FOR UPDATE', [id]);
  return rows[0] || null;
}

async function markVoid(client, id, { voidedBy, reason }) {
  await client.query(
    `UPDATE manual_cash_entries SET is_void = TRUE, voided_at = NOW(), voided_by = $1, void_reason = $2
      WHERE id = $3`,
    [voidedBy, reason, id]
  );
}

async function list({ page, limit }) {
  const count = await pool.query('SELECT COUNT(*)::int AS total FROM manual_cash_entries');
  const { rows } = await pool.query(
    `SELECT ${SELECT} ${FROM} ORDER BY e.entry_date DESC, e.id DESC LIMIT $1 OFFSET $2`,
    [limit, (page - 1) * limit]
  );
  return { rows, total: count.rows[0].total };
}

async function findById(id) {
  const { rows } = await pool.query(`SELECT ${SELECT} ${FROM} WHERE e.id = $1`, [id]);
  return rows[0] || null;
}

// Ledger totals by type (valid rows and their reversals both counted, so voids cancel out).
async function ledgerTotals() {
  const { rows } = await pool.query(
    `SELECT transaction_type,
            COALESCE(SUM(CASE WHEN direction = 'in' THEN amount ELSE -amount END), 0) AS net
       FROM cash_transactions
      GROUP BY transaction_type`
  );
  return rows;
}

module.exports = { insert, lockById, markVoid, list, findById, ledgerTotals };
