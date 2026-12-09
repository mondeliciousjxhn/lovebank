-- Phase 5: loan management, instalment schedules, member loan applications, manual cash entries.
-- Adds only. Nothing from earlier migrations is changed or removed.

-- ---------------------------------------------------------------------------------------
-- Member loan applications (a member asks for a loan; staff approve or reject it)
-- ---------------------------------------------------------------------------------------
CREATE TABLE loan_applications (
  id               BIGSERIAL PRIMARY KEY,
  member_id        BIGINT        NOT NULL REFERENCES members(id),
  requested_amount NUMERIC(14,2) NOT NULL CHECK (requested_amount > 0),
  term_months      INTEGER       NOT NULL CHECK (term_months BETWEEN 1 AND 60),
  purpose          TEXT          NOT NULL,
  status           VARCHAR(20)   NOT NULL DEFAULT 'submitted'
                   CHECK (status IN ('submitted', 'approved', 'rejected', 'withdrawn')),
  reviewed_by      BIGINT        REFERENCES users(id),
  reviewed_at      TIMESTAMPTZ,
  review_note      TEXT,
  loan_id          BIGINT        UNIQUE REFERENCES loans(id),
  created_at       TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  CHECK (status <> 'approved' OR loan_id IS NOT NULL),
  CHECK (status <> 'rejected' OR (review_note IS NOT NULL AND reviewed_at IS NOT NULL))
);
CREATE INDEX loan_applications_member_idx ON loan_applications (member_id);
CREATE INDEX loan_applications_status_idx ON loan_applications (status);
-- A member can have only one application waiting at a time
CREATE UNIQUE INDEX loan_applications_one_open
  ON loan_applications (member_id) WHERE status = 'submitted';

CREATE TRIGGER loan_applications_set_updated_at BEFORE UPDATE ON loan_applications
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------------------------
-- Extra loan columns: release and cancel details, link to the application
-- ---------------------------------------------------------------------------------------
ALTER TABLE loans
  ADD COLUMN release_date   DATE,
  ADD COLUMN released_by    BIGINT REFERENCES users(id),
  ADD COLUMN cancelled_at   TIMESTAMPTZ,
  ADD COLUMN cancelled_by   BIGINT REFERENCES users(id),
  ADD COLUMN cancel_reason  TEXT,
  ADD COLUMN application_id BIGINT UNIQUE REFERENCES loan_applications(id);

ALTER TABLE loans
  ADD CONSTRAINT loans_release_fields_together
    CHECK ((released_at IS NULL) = (release_date IS NULL)),
  ADD CONSTRAINT loans_release_after_loan_date
    CHECK (release_date IS NULL OR release_date >= loan_date),
  ADD CONSTRAINT loans_cancel_has_reason
    CHECK (status <> 'cancelled' OR (cancelled_at IS NOT NULL AND cancel_reason IS NOT NULL)),
  ADD CONSTRAINT loans_flat_rate_only_when_flat
    CHECK (interest_method = 'flat' OR (interest_rate = 0 AND interest_amount = 0)),
  ADD CONSTRAINT loans_total_is_principal_plus_interest
    CHECK (total_payable = principal_amount + interest_amount);

CREATE INDEX loans_member_status_idx ON loans (member_id, status);
CREATE INDEX loans_due_date_idx ON loans (due_date);
CREATE INDEX loans_loan_date_idx ON loans (loan_date);
CREATE INDEX loan_adjustments_valid_idx ON loan_adjustments (loan_id) WHERE is_void = FALSE;

-- ---------------------------------------------------------------------------------------
-- Instalment schedule. Created once when the loan is released and never changed.
-- Which instalments are paid is worked out from the valid payments (oldest first).
-- ---------------------------------------------------------------------------------------
CREATE TABLE loan_installments (
  id                 BIGSERIAL PRIMARY KEY,
  loan_id            BIGINT        NOT NULL REFERENCES loans(id),
  installment_number INTEGER       NOT NULL CHECK (installment_number > 0),
  due_date           DATE          NOT NULL,
  principal_due      NUMERIC(14,2) NOT NULL CHECK (principal_due >= 0),
  interest_due       NUMERIC(14,2) NOT NULL CHECK (interest_due >= 0),
  amount_due         NUMERIC(14,2) NOT NULL CHECK (amount_due > 0),
  created_at         TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  UNIQUE (loan_id, installment_number),
  CHECK (amount_due = principal_due + interest_due)
);
CREATE INDEX loan_installments_due_idx ON loan_installments (due_date);

CREATE OR REPLACE FUNCTION prevent_installment_changes()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'loan_installments cannot be changed or deleted';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER loan_installments_no_change
  BEFORE UPDATE OR DELETE ON loan_installments
  FOR EACH ROW EXECUTE FUNCTION prevent_installment_changes();

-- ---------------------------------------------------------------------------------------
-- Manual cash entries (Admin): opening balance, other income or expenses.
-- Each entry writes a manual_in / manual_out row to the cash ledger. Voiding adds a reversal.
-- ---------------------------------------------------------------------------------------
CREATE TABLE manual_cash_entries (
  id          BIGSERIAL PRIMARY KEY,
  direction   VARCHAR(3)    NOT NULL CHECK (direction IN ('in', 'out')),
  amount      NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  entry_date  DATE          NOT NULL,
  reason      TEXT          NOT NULL,
  recorded_by BIGINT        NOT NULL REFERENCES users(id),
  is_void     BOOLEAN       NOT NULL DEFAULT FALSE,
  voided_at   TIMESTAMPTZ,
  voided_by   BIGINT        REFERENCES users(id),
  void_reason TEXT,
  created_at  TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  CHECK (is_void = FALSE OR (voided_at IS NOT NULL AND void_reason IS NOT NULL))
);
CREATE INDEX manual_cash_entries_date_idx ON manual_cash_entries (entry_date);
CREATE INDEX cash_transactions_type_idx ON cash_transactions (transaction_type);
CREATE INDEX cash_transactions_member_idx ON cash_transactions (member_id);

-- ---------------------------------------------------------------------------------------
-- Settings
-- ---------------------------------------------------------------------------------------
INSERT INTO system_settings (setting_key, setting_value, description) VALUES
  ('max_active_loans_per_member', '3', 'Most unpaid loans (pending or released) a member may have at once')
ON CONFLICT (setting_key) DO NOTHING;

UPDATE system_settings
   SET description = 'Default loan interest rate (percent per month, flat on the principal)'
 WHERE setting_key = 'default_interest_rate';

-- Keep Supabase's public API out of the new tables (same as migration 005)
ALTER TABLE loan_applications   ENABLE ROW LEVEL SECURITY;
ALTER TABLE loan_installments   ENABLE ROW LEVEL SECURITY;
ALTER TABLE manual_cash_entries ENABLE ROW LEVEL SECURITY;
