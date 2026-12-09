-- One row per cutoff (15th and last day of each month)
CREATE TABLE contribution_periods (
  id            BIGSERIAL PRIMARY KEY,
  year          INTEGER     NOT NULL CHECK (year BETWEEN 2000 AND 2100),
  month         INTEGER     NOT NULL CHECK (month BETWEEN 1 AND 12),
  cutoff_number SMALLINT    NOT NULL CHECK (cutoff_number IN (1, 2)), -- 1 = 15th, 2 = last day
  cutoff_date   DATE        NOT NULL,
  status        VARCHAR(20) NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (year, month, cutoff_number)
);

-- One expected-amount row per member per cutoff
CREATE TABLE contributions (
  id                       BIGSERIAL PRIMARY KEY,
  member_id                BIGINT        NOT NULL REFERENCES members(id),
  contribution_period_id   BIGINT        NOT NULL REFERENCES contribution_periods(id),
  number_of_heads_snapshot INTEGER       NOT NULL CHECK (number_of_heads_snapshot >= 1),
  head_value_snapshot      NUMERIC(14,2) NOT NULL CHECK (head_value_snapshot >= 0),
  expected_amount          NUMERIC(14,2) NOT NULL CHECK (expected_amount >= 0),
  actual_amount            NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (actual_amount >= 0),
  status                   VARCHAR(20)   NOT NULL DEFAULT 'pending'
                           CHECK (status IN ('pending', 'paid', 'partial', 'no_contribution')),
  status_overridden        BOOLEAN       NOT NULL DEFAULT FALSE,
  last_payment_date        DATE,
  remarks                  TEXT,
  recorded_by              BIGINT        REFERENCES users(id),
  updated_by               BIGINT        REFERENCES users(id),
  created_at               TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  updated_at               TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  UNIQUE (member_id, contribution_period_id),
  CHECK (expected_amount = number_of_heads_snapshot * head_value_snapshot),
  CHECK (actual_amount <= expected_amount) -- overpayments are rejected
);
CREATE INDEX contributions_period_idx ON contributions (contribution_period_id);
CREATE INDEX contributions_status_idx ON contributions (status);

-- Each actual payment received (one cutoff can have several partial payments)
CREATE TABLE contribution_payments (
  id               BIGSERIAL PRIMARY KEY,
  contribution_id  BIGINT        NOT NULL REFERENCES contributions(id),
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
CREATE INDEX contribution_payments_contribution_idx ON contribution_payments (contribution_id);
CREATE INDEX contribution_payments_date_idx ON contribution_payments (payment_date);
CREATE UNIQUE INDEX contribution_payments_reference_unique
  ON contribution_payments (reference_number)
  WHERE reference_number IS NOT NULL AND is_void = FALSE;

CREATE TRIGGER contributions_set_updated_at BEFORE UPDATE ON contributions
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
