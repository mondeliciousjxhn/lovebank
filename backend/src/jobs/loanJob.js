const { ensureLoanStatuses } = require('../services/loanService');

const ONE_HOUR = 60 * 60 * 1000;

async function runOnce() {
  try {
    const result = await ensureLoanStatuses({ force: true });
    if (result.changed) console.log('Loan statuses updated:', result);
  } catch (err) {
    console.error('Loan status refresh failed:', err.message);
  }
}

// Overdue depends on today's date, so statuses are refreshed when the server starts, every hour,
// and whenever loan lists are opened (at most once a minute).
function startLoanJob() {
  runOnce();
  const timer = setInterval(runOnce, ONE_HOUR);
  timer.unref();
}

module.exports = { startLoanJob };
