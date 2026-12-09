-- The cash ledger: every money movement is its own row.
-- Cash balance = SUM of 'in' minus SUM of 'out'.
-- A void adds a reversing row (opposite direction, reverses_id set). Rows are never deleted.
CREATE TABLE cash_transactions (
  id               BIGSERIAL PRIMARY KEY,
  transaction_type VARCHAR(30)   NOT NULL
                   CHECK (transaction_type IN ('contribution_in', 'loan_release_out',
                                               'loan_repayment_in', 'manual_in', 'manual_out')),
  direction        VARCHAR(3)    NOT NULL CHECK (direction IN ('in', 'out')),
  amount           NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  transaction_date DATE          NOT NULL,
  source_table     VARCHAR(40)   NOT NULL,
  source_id        BIGINT        NOT NULL,
  member_id        BIGINT        REFERENCES members(id),
  reverses_id      BIGINT        REFERENCES cash_transactions(id),
  description      TEXT,
  recorded_by      BIGINT        NOT NULL REFERENCES users(id),
  created_at       TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);
CREATE INDEX cash_transactions_date_idx ON cash_transactions (transaction_date);
CREATE INDEX cash_transactions_source_idx ON cash_transactions (source_table, source_id);
CREATE UNIQUE INDEX cash_transactions_one_reversal
  ON cash_transactions (reverses_id) WHERE reverses_id IS NOT NULL;

CREATE TABLE audit_logs (
  id         BIGSERIAL PRIMARY KEY,
  user_id    BIGINT       REFERENCES users(id),
  action     VARCHAR(50)  NOT NULL,
  module     VARCHAR(50)  NOT NULL,
  record_id  BIGINT,
  old_values JSONB,
  new_values JSONB,
  reason     TEXT,
  ip_address VARCHAR(64),
  created_at TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX audit_logs_created_idx ON audit_logs (created_at DESC);
CREATE INDEX audit_logs_module_idx ON audit_logs (module, record_id);

-- Audit logs can never be edited or deleted
CREATE OR REPLACE FUNCTION prevent_audit_changes()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER audit_logs_no_change
  BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION prevent_audit_changes();
