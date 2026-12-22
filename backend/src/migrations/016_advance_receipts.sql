-- Phase 20: one receipt per advance payment.
--
-- An advance payment is one amount of money received, so it gets ONE receipt number, issued on
-- the contribution_advances row. The cutoff payments made from it no longer get their own.
-- Advances recorded before this migration keep the separate receipts they already have:
-- issued receipts are permanent.

ALTER TABLE receipts DROP CONSTRAINT receipts_source_table_check;
ALTER TABLE receipts ADD CONSTRAINT receipts_source_table_check
  CHECK (source_table IN ('contribution_payments', 'loan_payments', 'contribution_advances'));

CREATE OR REPLACE FUNCTION issue_payment_receipt()
RETURNS TRIGGER AS $$
DECLARE
  v_member BIGINT;
  v_year   INTEGER;
  v_seq    INTEGER;
BEGIN
  IF TG_TABLE_NAME = 'contribution_payments' THEN
    -- Covered by the receipt of its advance payment.
    IF NEW.advance_id IS NOT NULL THEN
      RETURN NEW;
    END IF;
    SELECT member_id INTO v_member FROM contributions WHERE id = NEW.contribution_id;
  ELSIF TG_TABLE_NAME = 'contribution_advances' THEN
    v_member := NEW.member_id;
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

CREATE TRIGGER contribution_advances_issue_receipt
  AFTER INSERT ON contribution_advances
  FOR EACH ROW EXECUTE FUNCTION issue_payment_receipt();
