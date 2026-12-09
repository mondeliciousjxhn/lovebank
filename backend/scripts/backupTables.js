// The tables in a LoveBank backup, in the order they must be restored (parents before children).
// schema_migrations is not copied: the target database runs the migrations itself.
module.exports = [
  'users',
  'system_settings',
  'setting_history',
  'members',
  'member_head_history',
  'contribution_periods',
  'contributions',
  'contribution_payments',
  'loans',
  'loan_applications',
  'loan_installments',
  'loan_payments',
  'loan_adjustments',
  'manual_cash_entries',
  'cash_transactions',
  'audit_logs',
];
