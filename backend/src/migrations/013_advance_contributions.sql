-- Phase 14: advance contributions.
--
-- A member may pay ahead for the rest of the current cycle. The money is split over the next
-- cutoffs (oldest first): each gets an ordinary contribution payment, receipt and cash-ledger
-- row, so every report, statement and the year-end payout treat it like any other payment.
-- The total can never exceed Heads x head value x the cycle's cutoffs (24 for a full year),
-- because a cutoff can never be paid more than its expected amount.
--
-- For that, a member's records for future cutoffs may be created early. "opens_on" says when
-- a cutoff opens for everyone else; the automatic generation only creates records for opened
-- cutoffs, so other members do not get future records early.

ALTER TABLE contribution_periods ADD COLUMN opens_on DATE;
UPDATE contribution_periods
   SET opens_on = CASE WHEN month = 12 THEN make_date(year, 11, 16)
                       WHEN cutoff_number = 1 THEN make_date(year, month, 1)
                       ELSE make_date(year, month, 16) END;
ALTER TABLE contribution_periods ALTER COLUMN opens_on SET NOT NULL;
ALTER TABLE contribution_periods ADD CONSTRAINT contribution_periods_opens_before_due
  CHECK (opens_on <= due_date);

-- One row per advance payment as it was received; its cutoff payments point back to it.
CREATE TABLE contribution_advances (
  id               BIGSERIAL     PRIMARY KEY,
  member_id        BIGINT        NOT NULL REFERENCES members(id),
  cycle_year       INTEGER       NOT NULL CHECK (cycle_year BETWEEN 2000 AND 2100),
  amount           NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  payment_date     DATE          NOT NULL,
  payment_method   VARCHAR(30)   NOT NULL,
  reference_number VARCHAR(100),
  remarks          TEXT,
  recorded_by      BIGINT        NOT NULL REFERENCES users(id),
  created_at       TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);
CREATE INDEX contribution_advances_member_idx ON contribution_advances (member_id, cycle_year);
ALTER TABLE contribution_advances ENABLE ROW LEVEL SECURITY;

ALTER TABLE contribution_payments ADD COLUMN advance_id BIGINT REFERENCES contribution_advances(id);
CREATE INDEX contribution_payments_advance_idx ON contribution_payments (advance_id) WHERE advance_id IS NOT NULL;
