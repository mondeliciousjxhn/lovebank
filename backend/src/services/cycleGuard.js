const AppError = require('../utils/AppError');

// Closing a cycle takes this lock alone; changing a contribution takes it shared, so no
// contribution can change while a cycle is being closed.
const CYCLE_LOCK = 412003;

// Contributions of a closed cycle cannot change. Call inside the transaction that changes one.
async function assertCycleOpen(client, year) {
  await client.query('SELECT pg_advisory_xact_lock_shared($1)', [CYCLE_LOCK]);
  const { rows } = await client.query('SELECT 1 FROM cycles WHERE cycle_year = $1', [Number(year)]);
  if (rows.length) {
    throw new AppError(`The ${year} cycle is closed. Its contributions can no longer be changed.`, 409, 'CYCLE_CLOSED');
  }
}

module.exports = { CYCLE_LOCK, assertCycleOpen };
