const { pool } = require('../config/db');
const { createFilter } = require('../utils/sql');

// Read-only. Audit logs can never be edited or deleted (a database trigger blocks it).
function auditFilter(f) {
  const w = createFilter();
  if (f.userId) w.add('a.user_id = ?', f.userId);
  if (f.module) w.add('a.module = ?', f.module);
  if (f.action) w.add('a.action = ?', f.action);
  if (f.recordId) w.add('a.record_id = ?', f.recordId);
  if (f.from) w.add("(a.created_at AT TIME ZONE 'Asia/Manila')::date >= ?", f.from);
  if (f.to) w.add("(a.created_at AT TIME ZONE 'Asia/Manila')::date <= ?", f.to);
  return w;
}

async function list(f, { page, limit }) {
  const w = auditFilter(f);
  const count = await pool.query(`SELECT COUNT(*)::int AS total FROM audit_logs a ${w.where()}`, w.params);
  const { rows } = await pool.query(
    `SELECT a.id, a.created_at, a.user_id, u.username, u.role, a.action, a.module, a.record_id,
            a.old_values, a.new_values, a.reason, a.ip_address
       FROM audit_logs a LEFT JOIN users u ON u.id = a.user_id
       ${w.where()}
      ORDER BY a.created_at DESC, a.id DESC
      LIMIT ${limit} OFFSET ${(page - 1) * limit}`,
    w.params
  );
  return { rows, total: count.rows[0].total };
}

async function options() {
  const [modules, actions, users] = await Promise.all([
    pool.query('SELECT DISTINCT module FROM audit_logs ORDER BY module'),
    pool.query('SELECT DISTINCT module, action FROM audit_logs ORDER BY action'),
    pool.query(
      `SELECT DISTINCT u.id, u.username, u.role FROM audit_logs a JOIN users u ON u.id = a.user_id
        ORDER BY u.username`
    ),
  ]);
  return {
    modules: modules.rows.map((r) => r.module),
    actions: actions.rows,
    users: users.rows,
  };
}

module.exports = { list, options };
