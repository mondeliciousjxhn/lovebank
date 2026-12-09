-- Phase 13: yearly cycles and the year-end payout.
--
-- A cycle runs from 1 January to 15 December. The first cycle is set by "cycle_start_year"
-- (2027): no contribution records are created for earlier cutoffs. December's two cutoffs are
-- due together with the 30 November cutoff. On or after 15 December an Admin closes the cycle:
-- each member's remaining loan balance is settled from their payout (a loan payment
-- "Deducted from payout", no cash moves), and the net payout leaves the cash ledger with a
-- Payout Voucher (PV-YYYY-NNNNNN).

INSERT INTO system_settings (setting_key, setting_value, description) VALUES
  ('cycle_start_year', '2027', 'First contribution cycle (1 January to 15 December). No records are created for earlier cutoffs.')
ON CONFLICT (setting_key) DO NOTHING;

-- The day a cutoff must be paid by. The same as the cutoff date, except that December's two
-- cutoffs are due on 30 November. Cutoffs created before Phase 13 keep their cutoff date.
ALTER TABLE contribution_periods ADD COLUMN due_date DATE;
UPDATE contribution_periods SET due_date = cutoff_date;
ALTER TABLE contribution_periods ALTER COLUMN due_date SET NOT NULL;
ALTER TABLE contribution_periods ADD CONSTRAINT contribution_periods_due_not_after_cutoff
  CHECK (due_date <= cutoff_date);
CREATE INDEX contribution_periods_due_idx ON contribution_periods (due_date);

-- One row per closed cycle, with the figures as they were when it was closed.
CREATE TABLE cycles (
  cycle_year          INTEGER       PRIMARY KEY CHECK (cycle_year BETWEEN 2000 AND 2100),
  start_date          DATE          NOT NULL,
  end_date            DATE          NOT NULL,
  total_contributions NUMERIC(14,2) NOT NULL,
  total_interest      NUMERIC(14,2) NOT NULL,
  total_heads         INTEGER       NOT NULL CHECK (total_heads >= 0),
  dividend_per_head   NUMERIC(14,2) NOT NULL,
  total_deductions    NUMERIC(14,2) NOT NULL,
  total_net_payout    NUMERIC(14,2) NOT NULL,
  closed_by           BIGINT        NOT NULL REFERENCES users(id),
  closed_at           TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  CHECK (end_date > start_date)
);

CREATE TABLE payout_voucher_counters (
  voucher_year INTEGER PRIMARY KEY CHECK (voucher_year BETWEEN 2000 AND 2100),
  last_number  INTEGER NOT NULL CHECK (last_number >= 0)
);

-- One payout per member per closed cycle.
--   gross = contributed + interest_share;  net_payout = gross - loan_deduction
CREATE TABLE cycle_payouts (
  id              BIGSERIAL     PRIMARY KEY,
  cycle_year      INTEGER       NOT NULL REFERENCES cycles(cycle_year),
  member_id       BIGINT        NOT NULL REFERENCES members(id),
  voucher_number  VARCHAR(20)   NOT NULL UNIQUE,
  number_of_heads INTEGER       NOT NULL CHECK (number_of_heads >= 0),
  contributed     NUMERIC(14,2) NOT NULL CHECK (contributed >= 0),
  interest_share  NUMERIC(14,2) NOT NULL CHECK (interest_share >= 0),
  loan_balance    NUMERIC(14,2) NOT NULL CHECK (loan_balance >= 0),
  loan_deduction  NUMERIC(14,2) NOT NULL CHECK (loan_deduction >= 0),
  net_payout      NUMERIC(14,2) NOT NULL CHECK (net_payout >= 0),
  is_void         BOOLEAN       NOT NULL DEFAULT FALSE,
  voided_at       TIMESTAMPTZ,
  voided_by       BIGINT        REFERENCES users(id),
  void_reason     TEXT,
  created_by      BIGINT        NOT NULL REFERENCES users(id),
  created_at      TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  UNIQUE (cycle_year, member_id),
  CHECK (loan_deduction <= loan_balance),
  CHECK (net_payout = contributed + interest_share - loan_deduction),
  CHECK (is_void = FALSE OR (voided_at IS NOT NULL AND void_reason IS NOT NULL))
);
CREATE INDEX cycle_payouts_member_idx ON cycle_payouts (member_id);

ALTER TABLE cycles                  ENABLE ROW LEVEL SECURITY;
ALTER TABLE payout_voucher_counters ENABLE ROW LEVEL SECURITY;
ALTER TABLE cycle_payouts           ENABLE ROW LEVEL SECURITY;

-- Net payouts leave the cash ledger as "payout_out".
ALTER TABLE cash_transactions DROP CONSTRAINT cash_transactions_transaction_type_check;
ALTER TABLE cash_transactions ADD CONSTRAINT cash_transactions_transaction_type_check
  CHECK (transaction_type IN ('contribution_in', 'loan_release_out', 'loan_repayment_in',
                              'manual_in', 'manual_out', 'payout_out'));
