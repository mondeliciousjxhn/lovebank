// The tables in a LoveBank backup, in the order they must be restored (parents before children).
// schema_migrations is not copied: the target database runs the migrations itself.
// (Phase 13.1: receipts and the year-end tables were added; Phase 14: advance payments;
//  Phase 23: the Pay by QR cards.
//  Older backups simply do not have them.)
const TABLES = [
  'users',
  'system_settings',
  'setting_history',
  'members',
  'member_head_history',
  'contribution_periods',
  'contributions',
  'contribution_advances',
  'contribution_payments',
  'loans',
  'loan_applications',
  'loan_installments',
  'loan_payments',
  'loan_adjustments',
  'manual_cash_entries',
  'cash_transactions',
  'audit_logs',
  'receipt_counters',
  'receipts',
  'cycles',
  'payout_voucher_counters',
  'cycle_payouts',
  'payment_accounts',
];

// Tables whose key is not a numeric "id" column.
const KEYS = { receipt_counters: 'receipt_year', cycles: 'cycle_year', payout_voucher_counters: 'voucher_year' };

module.exports = TABLES;
module.exports.keyOf = (table) => KEYS[table] || 'id';
