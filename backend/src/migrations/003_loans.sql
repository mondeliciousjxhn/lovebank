CREATE SEQUENCE loan_reference_seq START 1;

CREATE TABLE loans (
  id               BIGSERIAL PRIMARY KEY,
  member_id        BIGINT        NOT NULL REFERENCES members(id),
  loan_reference   VARCHAR(30)   NOT NULL UNIQUE,
  principal_amount NUMERIC(14,2) NOT NULL CHECK (principal_amount > 0),
  interest_rate    NUMERIC(6,3)  NOT NULL DEFAULT 0 CHECK (interest_rate >= 0),
  interest_method  VARCHAR(20)   NOT NULL DEFAULT 'flat' CHECK (interest_method IN ('none', 'flat')),
  interest_amount  NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (interest_amount >= 0),
  total_payable    NUMERIC(14,2) NOT NULL CHECK (total_payable > 0),
  loan_term_months INTEGER       CHECK (loan_term_months IS NULL OR loan_term_months > 0),
  loan_date        DATE          NOT NULL,
  released_at      TIMESTAMPTZ,
  due_date         DATE,
  status           VARCHAR(20)   NOT NULL DEFAULT 'pending'
                   CHECK (status IN ('pending', 'approved', 'released', 'active',
                                     'partially_paid', 'fully_paid', 'overdue', 'cancelled')),
  remarks          TEXT,
  registered_by    BIGINT        NOT NULL REFERENCES users(id),
  approved_by      BIGINT        REFERENCES users(id),
  deleted_at       TIMESTAMPTZ,
  created_at       TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  CHECK (total_payable >= principal_amount),
  CHECK (due_date IS NULL OR due_date >= loan_date)
);
CREATE INDEX loans_member_idx ON loans (member_id);
CREATE INDEX loans_status_idx ON loans (status);

CREATE TABLE loan_payments (
  id               BIGSERIAL PRIMARY KEY,
  loan_id          BIGINT        NOT NULL REFERENCES loans(id),
  amount           NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  payment_date     DATE          NOT NULL,
  payment_method   VARCHAR(30)   NOT NULL DEFAULT 'cash',
  reference_number VARCHAR(100),
  remarks          TEXT,
  is_void          BOOLEAN       NOT NULL DEFAULT FALSE,
  voided_at        TIMESTAMPTZ,
  voided_by        BIGINT        REFERENCES users(id),
  void_reason      TEXT,
  recorded_by      BIGINT        NOT NULL REFERENCES users(id),
  created_at       TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  CHECK (is_void = FALSE OR (voided_at IS NOT NULL AND void_reason IS NOT NULL))
);
CREATE INDEX loan_payments_loan_idx ON loan_payments (loan_id);
CREATE INDEX loan_payments_date_idx ON loan_payments (payment_date);
CREATE UNIQUE INDEX loan_payments_reference_unique
  ON loan_payments (reference_number)
  WHERE reference_number IS NOT NULL AND is_void = FALSE;

-- Positive amount = reduces the balance (waiver). Negative amount = increases it.
CREATE TABLE loan_adjustments (
  id          BIGSERIAL PRIMARY KEY,
  loan_id     BIGINT        NOT NULL REFERENCES loans(id),
  amount      NUMERIC(14,2) NOT NULL CHECK (amount <> 0),
  reason      TEXT          NOT NULL,
  adjusted_by BIGINT        NOT NULL REFERENCES users(id),
  is_void     BOOLEAN       NOT NULL DEFAULT FALSE,
  voided_at   TIMESTAMPTZ,
  voided_by   BIGINT        REFERENCES users(id),
  void_reason TEXT,
  created_at  TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  CHECK (is_void = FALSE OR (voided_at IS NOT NULL AND void_reason IS NOT NULL))
);
CREATE INDEX loan_adjustments_loan_idx ON loan_adjustments (loan_id);

CREATE TRIGGER loans_set_updated_at BEFORE UPDATE ON loans
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
