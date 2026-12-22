const { pool } = require('../config/db');

const FIELDS = `id, method, account_name, account_number, for_contribution, for_loan, note,
  image, image_type, is_active, updated_at`;

async function list({ includeHidden }) {
  const { rows } = await pool.query(
    `SELECT ${FIELDS} FROM payment_accounts ${includeHidden ? '' : 'WHERE is_active'} ORDER BY id`
  );
  return rows;
}

async function lockById(client, id) {
  const { rows } = await client.query(`SELECT ${FIELDS} FROM payment_accounts WHERE id = $1 FOR UPDATE`, [id]);
  return rows[0] || null;
}

const values = (a, userId) => [a.method, a.account_name, a.account_number, a.for_contribution, a.for_loan, a.note,
  a.image, a.image_type, a.is_active, userId];

async function create(client, account, userId) {
  const { rows } = await client.query(
    `INSERT INTO payment_accounts (method, account_name, account_number, for_contribution, for_loan, note,
                                   image, image_type, is_active, updated_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING ${FIELDS}`,
    values(account, userId)
  );
  return rows[0];
}

async function update(client, id, account, userId) {
  const { rows } = await client.query(
    `UPDATE payment_accounts
        SET method = $1, account_name = $2, account_number = $3, for_contribution = $4, for_loan = $5, note = $6,
            image = $7, image_type = $8, is_active = $9, updated_by = $10, updated_at = NOW()
      WHERE id = $11 RETURNING ${FIELDS}`,
    [...values(account, userId), id]
  );
  return rows[0];
}

const remove = (client, id) => client.query('DELETE FROM payment_accounts WHERE id = $1', [id]);

module.exports = { list, lockById, create, update, remove };
