-- Phase 6: indexes for the dashboard totals. Adds only.
CREATE INDEX IF NOT EXISTS contribution_payments_date_valid_idx
  ON contribution_payments (payment_date) WHERE is_void = FALSE;
CREATE INDEX IF NOT EXISTS loan_payments_valid_idx
  ON loan_payments (loan_id) WHERE is_void = FALSE;
CREATE INDEX IF NOT EXISTS loans_release_date_idx
  ON loans (release_date) WHERE release_date IS NOT NULL;
CREATE INDEX IF NOT EXISTS contributions_member_status_idx
  ON contributions (member_id, status);
CREATE INDEX IF NOT EXISTS members_created_idx
  ON members (created_at DESC);
