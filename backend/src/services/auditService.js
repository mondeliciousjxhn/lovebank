const { pool } = require('../config/db');

// Never put passwords or hashes in oldValues/newValues.
async function logAudit(
  { userId = null, action, module, recordId = null, oldValues = null, newValues = null, reason = null, ip = null },
  client = null
) {
  const runner = client || pool;
  await runner.query(
    `INSERT INTO audit_logs (user_id, action, module, record_id, old_values, new_values, reason, ip_address)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      userId,
      action,
      module,
      recordId,
      oldValues ? JSON.stringify(oldValues) : null,
      newValues ? JSON.stringify(newValues) : null,
      reason,
      ip,
    ]
  );
}

module.exports = { logAudit };
