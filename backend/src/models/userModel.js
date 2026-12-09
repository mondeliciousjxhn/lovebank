const { pool } = require('../config/db');

// Every function accepts an optional database client so it can run inside a transaction.
const run = (client) => client || pool;

const COLUMNS =
  'id, username, password_hash, role, status, must_change_password, token_version, last_login_at, created_at';

const findByUsername = async (username, client) => {
  const { rows } = await run(client).query(
    `SELECT ${COLUMNS} FROM users WHERE LOWER(username) = LOWER($1) AND deleted_at IS NULL`,
    [username]
  );
  return rows[0] || null;
};

const findById = async (id, client) => {
  const { rows } = await run(client).query(
    `SELECT ${COLUMNS} FROM users WHERE id = $1 AND deleted_at IS NULL`,
    [id]
  );
  return rows[0] || null;
};

const touchLastLogin = (id) =>
  pool.query('UPDATE users SET last_login_at = NOW() WHERE id = $1', [id]);

// The user chose a new password themselves. Older login tokens stop working.
const updatePassword = async (id, passwordHash) => {
  const { rows } = await pool.query(
    `UPDATE users SET password_hash = $1, must_change_password = FALSE, token_version = token_version + 1
      WHERE id = $2 RETURNING ${COLUMNS}`,
    [passwordHash, id]
  );
  return rows[0];
};

// Ends every session of this user (logout).
const bumpTokenVersion = (id, client) =>
  run(client).query('UPDATE users SET token_version = token_version + 1 WHERE id = $1', [id]);

// Locks the user row (inside a transaction).
const lockById = async (client, id) => {
  const { rows } = await client.query(
    `SELECT ${COLUMNS} FROM users WHERE id = $1 AND deleted_at IS NULL FOR UPDATE`,
    [id]
  );
  return rows[0] || null;
};

// Active admins, locked, so two admins can't deactivate each other at the same moment.
const lockActiveAdmins = async (client) => {
  const { rows } = await client.query(
    "SELECT id FROM users WHERE role = 'admin' AND status = 'active' AND deleted_at IS NULL ORDER BY id FOR UPDATE"
  );
  return rows.map((r) => r.id);
};

// Staff set a temporary password: the user must change it at next login.
const resetPassword = (id, passwordHash, client) =>
  run(client).query(
    'UPDATE users SET password_hash = $1, must_change_password = TRUE, token_version = token_version + 1 WHERE id = $2',
    [passwordHash, id]
  );

const setStatus = (id, status, client) =>
  run(client).query(
    'UPDATE users SET status = $1, token_version = token_version + 1 WHERE id = $2',
    [status, id]
  );

const listUsers = async () => {
  const { rows } = await pool.query(
    `SELECT id, username, role, status, must_change_password, last_login_at, created_at
       FROM users WHERE deleted_at IS NULL ORDER BY id`
  );
  return rows;
};

const createUser = async ({ username, passwordHash, role }, client) => {
  const { rows } = await run(client).query(
    `INSERT INTO users (username, password_hash, role)
     VALUES ($1, $2, $3)
     RETURNING id, username, role, status, must_change_password, created_at`,
    [username, passwordHash, role]
  );
  return rows[0];
};

module.exports = {
  findByUsername,
  findById,
  touchLastLogin,
  updatePassword,
  bumpTokenVersion,
  lockById,
  lockActiveAdmins,
  resetPassword,
  setStatus,
  listUsers,
  createUser,
};
