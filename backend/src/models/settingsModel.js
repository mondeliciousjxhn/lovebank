const { pool } = require('../config/db');

const getValue = async (key, client) => {
  const { rows } = await (client || pool).query(
    'SELECT setting_value FROM system_settings WHERE setting_key = $1',
    [key]
  );
  return rows[0] ? rows[0].setting_value : null;
};

// Changes a setting and keeps a history row. Returns the previous value.
const setValue = async (client, { key, value, changedBy }) => {
  const old = await getValue(key, client);
  await client.query(
    'UPDATE system_settings SET setting_value = $1, updated_by = $2, updated_at = NOW() WHERE setting_key = $3',
    [value, changedBy, key]
  );
  await client.query(
    'INSERT INTO setting_history (setting_key, old_value, new_value, changed_by) VALUES ($1, $2, $3, $4)',
    [key, old, value, changedBy]
  );
  return old;
};

const listHistory = async (keys) => {
  const { rows } = await pool.query(
    `SELECT h.id, h.setting_key, h.old_value, h.new_value, h.created_at, u.username AS changed_by_username
       FROM setting_history h
       LEFT JOIN users u ON u.id = h.changed_by
      WHERE h.setting_key = ANY($1::text[])
      ORDER BY h.id DESC
      LIMIT 50`,
    [keys]
  );
  return rows;
};

module.exports = { getValue, setValue, listHistory };
