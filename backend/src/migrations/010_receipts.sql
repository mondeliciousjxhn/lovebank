-- Phase 11: payment receipts.
--
-- Every contribution payment and loan payment gets one receipt number, for example
-- AV-2026-000123. The number is created by a database trigger in the SAME transaction as the
-- payment, so a payment can never exist without its receipt, and a payment that fails (rolled
-- back) does not use up a number. Both payment types share one series per year (Philippine
-- time). Numbers are never reused: a voided payment keeps its receipt, which then prints VOID.

CREATE TABLE receipt_counters (
  receipt_year INTEGER PRIMARY KEY CHECK (receipt_year BETWEEN 2000 AND 2100),
  last_number  INTEGER NOT NULL CHECK (last_number >= 0)
);

CREATE TABLE receipts (
  id             BIGSERIAL PRIMARY KEY,
  receipt_number VARCHAR(20)   NOT NULL UNIQUE,
  receipt_year   INTEGER       NOT NULL,
  sequence       INTEGER       NOT NULL CHECK (sequence > 0),
  source_table   VARCHAR(40)   NOT NULL CHECK (source_table IN ('contribution_payments', 'loan_payments')),
  payment_id     BIGINT        NOT NULL,
  member_id      BIGINT        NOT NULL REFERENCES members(id),
  amount         NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  issued_at      TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  UNIQUE (source_table, payment_id),
  UNIQUE (receipt_year, sequence)
);
CREATE INDEX receipts_member_idx ON receipts (member_id);

ALTER TABLE receipt_counters ENABLE ROW LEVEL SECURITY;
ALTER TABLE receipts         ENABLE ROW LEVEL SECURITY;

-- Receipts are permanent: they cannot be changed or deleted.
CREATE OR REPLACE FUNCTION prevent_receipt_changes()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'receipts cannot be changed or deleted';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER receipts_no_change
  BEFORE UPDATE OR DELETE ON receipts
  FOR EACH ROW EXECUTE FUNCTION prevent_receipt_changes();

-- Takes the next number for a year. The counter row is locked until the transaction ends, so
-- two payments saved at the same moment always get different, consecutive numbers.
CREATE OR REPLACE FUNCTION next_receipt_sequence(p_year INTEGER)
RETURNS INTEGER AS $$
DECLARE
  n INTEGER;
BEGIN
  INSERT INTO receipt_counters (receipt_year, last_number) VALUES (p_year, 1)
  ON CONFLICT (receipt_year) DO UPDATE SET last_number = receipt_counters.last_number + 1
  RETURNING last_number INTO n;
  RETURN n;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION issue_payment_receipt()
RETURNS TRIGGER AS $$
DECLARE
  v_member BIGINT;
  v_year   INTEGER;
  v_seq    INTEGER;
BEGIN
  IF TG_TABLE_NAME = 'contribution_payments' THEN
    SELECT member_id INTO v_member FROM contributions WHERE id = NEW.contribution_id;
  ELSE
    SELECT member_id INTO v_member FROM loans WHERE id = NEW.loan_id;
  END IF;
  v_year := EXTRACT(YEAR FROM (NEW.created_at AT TIME ZONE 'Asia/Manila'))::INTEGER;
  v_seq := next_receipt_sequence(v_year);
  INSERT INTO receipts (receipt_number, receipt_year, sequence, source_table, payment_id,
                        member_id, amount, issued_at)
  VALUES ('AV-' || v_year || '-' || LPAD(v_seq::text, 6, '0'), v_year, v_seq, TG_TABLE_NAME,
          NEW.id, v_member, NEW.amount, NEW.created_at);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Payments recorded before Phase 11 get numbers too, in the order they were recorded.
WITH old AS (
  SELECT 'contribution_payments'::text AS source_table, cp.id AS payment_id, c.member_id,
         cp.amount, cp.created_at
    FROM contribution_payments cp JOIN contributions c ON c.id = cp.contribution_id
  UNION ALL
  SELECT 'loan_payments', lp.id, l.member_id, lp.amount, lp.created_at
    FROM loan_payments lp JOIN loans l ON l.id = lp.loan_id
), numbered AS (
  SELECT old.*,
         EXTRACT(YEAR FROM (created_at AT TIME ZONE 'Asia/Manila'))::INTEGER AS receipt_year,
         ROW_NUMBER() OVER (
           PARTITION BY EXTRACT(YEAR FROM (created_at AT TIME ZONE 'Asia/Manila'))
           ORDER BY created_at, source_table, payment_id
         )::INTEGER AS sequence
    FROM old
)
INSERT INTO receipts (receipt_number, receipt_year, sequence, source_table, payment_id,
                      member_id, amount, issued_at)
SELECT 'AV-' || receipt_year || '-' || LPAD(sequence::text, 6, '0'), receipt_year, sequence,
       source_table, payment_id, member_id, amount, created_at
  FROM numbered;

INSERT INTO receipt_counters (receipt_year, last_number)
SELECT receipt_year, MAX(sequence) FROM receipts GROUP BY receipt_year;

CREATE TRIGGER contribution_payments_issue_receipt
  AFTER INSERT ON contribution_payments
  FOR EACH ROW EXECUTE FUNCTION issue_payment_receipt();

CREATE TRIGGER loan_payments_issue_receipt
  AFTER INSERT ON loan_payments
  FOR EACH ROW EXECUTE FUNCTION issue_payment_receipt();
