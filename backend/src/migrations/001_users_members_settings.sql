-- Keeps updated_at current automatically
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TABLE users (
  id                   BIGSERIAL PRIMARY KEY,
  username             VARCHAR(50)  NOT NULL,
  password_hash        TEXT         NOT NULL,
  role                 VARCHAR(20)  NOT NULL CHECK (role IN ('admin', 'moderator', 'member')),
  status               VARCHAR(20)  NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  must_change_password BOOLEAN      NOT NULL DEFAULT TRUE,
  last_login_at        TIMESTAMPTZ,
  deleted_at           TIMESTAMPTZ,
  created_at           TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX users_username_unique ON users (LOWER(username));

CREATE SEQUENCE member_number_seq START 1;

CREATE TABLE members (
  id              BIGSERIAL PRIMARY KEY,
  user_id         BIGINT       NOT NULL UNIQUE REFERENCES users(id),
  member_number   VARCHAR(20)  NOT NULL UNIQUE,
  first_name      VARCHAR(100) NOT NULL,
  middle_name     VARCHAR(100),
  last_name       VARCHAR(100) NOT NULL,
  contact_number  VARCHAR(30),
  email           VARCHAR(150),
  address         TEXT,
  number_of_heads INTEGER      NOT NULL DEFAULT 1 CHECK (number_of_heads >= 1),
  date_registered DATE         NOT NULL DEFAULT ((NOW() AT TIME ZONE 'Asia/Manila')::date),
  status          VARCHAR(20)  NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  registered_by   BIGINT       REFERENCES users(id),
  deleted_at      TIMESTAMPTZ,
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX members_status_idx ON members (status);
CREATE INDEX members_last_name_idx ON members (LOWER(last_name));

-- Every change to a member's Heads (history stays intact)
CREATE TABLE member_head_history (
  id             BIGSERIAL PRIMARY KEY,
  member_id      BIGINT      NOT NULL REFERENCES members(id),
  old_heads      INTEGER,
  new_heads      INTEGER     NOT NULL CHECK (new_heads >= 1),
  effective_date DATE        NOT NULL DEFAULT ((NOW() AT TIME ZONE 'Asia/Manila')::date),
  changed_by     BIGINT      REFERENCES users(id),
  reason         TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX member_head_history_member_idx ON member_head_history (member_id);

CREATE TABLE system_settings (
  id            BIGSERIAL PRIMARY KEY,
  setting_key   VARCHAR(100) NOT NULL UNIQUE,
  setting_value TEXT         NOT NULL,
  description   TEXT,
  updated_by    BIGINT       REFERENCES users(id),
  updated_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- Every change to a setting (e.g. the Head value)
CREATE TABLE setting_history (
  id          BIGSERIAL PRIMARY KEY,
  setting_key VARCHAR(100) NOT NULL,
  old_value   TEXT,
  new_value   TEXT         NOT NULL,
  changed_by  BIGINT       REFERENCES users(id),
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

INSERT INTO system_settings (setting_key, setting_value, description) VALUES
  ('head_value', '500', 'Fixed contribution value per Head (PHP)'),
  ('default_interest_rate', '3', 'Default flat loan interest rate (percent)'),
  ('default_interest_method', 'flat', 'Default loan interest method (none or flat)'),
  ('moderator_can_edit_head_value', 'false', 'Allow Moderators to change the Head value'),
  ('loan_approval_required', 'false', 'Require approval before a loan can be released'),
  ('currency', 'PHP', 'System currency'),
  ('timezone', 'Asia/Manila', 'System timezone');

CREATE TRIGGER users_set_updated_at BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER members_set_updated_at BEFORE UPDATE ON members
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER system_settings_set_updated_at BEFORE UPDATE ON system_settings
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
