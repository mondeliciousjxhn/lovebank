-- Phase 23: the cards on the "Pay by QR" page. One row per account members can pay to.
-- The QR image is kept here (not on the server's disk, which Render clears), so backups include it.
CREATE TABLE payment_accounts (
  id               BIGSERIAL    PRIMARY KEY,
  method           VARCHAR(30)  NOT NULL CHECK (method IN ('gcash', 'maribank', 'bank_transfer')),
  account_name     VARCHAR(100) NOT NULL,
  account_number   VARCHAR(50)  NOT NULL,
  for_contribution BOOLEAN      NOT NULL,
  for_loan         BOOLEAN      NOT NULL,
  note             VARCHAR(300),
  image            BYTEA        NOT NULL CHECK (OCTET_LENGTH(image) <= 1048576),
  image_type       VARCHAR(20)  NOT NULL CHECK (image_type IN ('image/png', 'image/jpeg')),
  is_active        BOOLEAN      NOT NULL DEFAULT TRUE,
  updated_by       BIGINT       NOT NULL REFERENCES users(id),
  created_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  CHECK (for_contribution OR for_loan)
);
-- Keep Supabase's public API out of the table (same as migration 005).
ALTER TABLE payment_accounts ENABLE ROW LEVEL SECURITY;
