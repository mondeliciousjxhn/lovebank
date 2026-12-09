const { pool } = require('../config/db');

// "Today" in the Philippines, as 'YYYY-MM-DD', according to the database clock.
async function getToday(client = null) {
  const { rows } = await (client || pool).query(
    "SELECT (NOW() AT TIME ZONE 'Asia/Manila')::date AS today"
  );
  return rows[0].today;
}

module.exports = { getToday };
