// Plain-English labels used in reports and exports (the frontend has matching ones).
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September',
  'October', 'November', 'December'];
const SHORT = MONTHS.map((m) => m.slice(0, 3));

const STATUS = {
  pending: 'Pending', paid: 'Paid', partial: 'Partial', no_contribution: 'No Contribution',
  approved: 'Approved', released: 'Released', partially_paid: 'Partially Paid', fully_paid: 'Fully Paid',
  overdue: 'Overdue', cancelled: 'Cancelled', active: 'Active', inactive: 'Inactive',
};
const METHODS = {
  cash: 'Cash', gcash: 'GCash', maribank: 'MariBank', bank_transfer: 'Bank Transfer', maya: 'Maya', other: 'Other',
  payout_deduction: 'Deducted from payout',
};
const LEDGER = {
  contribution_in: 'Contribution', loan_release_out: 'Loan release', loan_repayment_in: 'Loan repayment',
  manual_in: 'Manual cash in', manual_out: 'Manual cash out', payout_out: 'Year-end payout',
};

// 'YYYY-MM-DD' -> 'Dec 15, 2026'
function dateLabel(value) {
  if (!value) return '';
  const [y, m, d] = String(value).slice(0, 10).split('-').map(Number);
  return `${SHORT[m - 1]} ${d}, ${y}`;
}
// 'YYYY-MM' -> 'December 2026'
const monthLabel = (ym) => (ym ? `${MONTHS[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}` : '');
const cutoffLabel = (n) => (Number(n) === 1 ? '15th' : 'End of month');
const status = (s) => STATUS[s] || s || '';
const method = (m) => METHODS[m] || m || '';
const ledgerType = (t) => LEDGER[t] || t;
const interest = (methodName, rate) =>
  (methodName === 'none' ? 'No interest' : `${Number(rate)}% per month (flat)`);

module.exports = { dateLabel, monthLabel, cutoffLabel, status, method, ledgerType, interest, MONTHS };
