const { pool } = require('../config/db');

// The cash ledger. Rows are never edited or deleted. A void adds a reversing row.
const insert = async (client, tx) => {
  const { rows } = await client.query(
    `INSERT INTO cash_transactions
       (transaction_type, direction, amount, transaction_date, source_table, source_id,
        member_id, reverses_id, description, recorded_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     RETURNING id`,
    [
      tx.type,
      tx.direction,
      tx.amount,
      tx.date,
      tx.sourceTable,
      tx.sourceId,
      tx.memberId || null,
      tx.reversesId || null,
      tx.description || null,
      tx.recordedBy,
    ]
  );
  return rows[0].id;
};

const findOriginal = async (client, sourceTable, sourceId) => {
  const { rows } = await client.query(
    `SELECT * FROM cash_transactions
      WHERE source_table = $1 AND source_id = $2 AND reverses_id IS NULL
      ORDER BY id LIMIT 1`,
    [sourceTable, sourceId]
  );
  return rows[0] || null;
};

// Cash balance = money in minus money out, over every ledger row.
const balance = async (client = null) => {
  const { rows } = await (client || pool).query(
    `SELECT COALESCE(SUM(CASE WHEN direction = 'in' THEN amount ELSE -amount END), 0) AS balance
       FROM cash_transactions`
  );
  return rows[0].balance;
};

// Money leaving the cash box (loan releases, manual cash out) is checked against the balance.
// This lock makes those checks happen one at a time, so two releases cannot both pass.
const lockForCashOut = (client) => client.query('SELECT pg_advisory_xact_lock(412002)');

module.exports = { insert, findOriginal, balance, lockForCashOut };
