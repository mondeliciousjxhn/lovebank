-- Phase 7: ending sessions for real, and faster audit log filters. Adds only.

-- Every login token carries this number. Logging out, changing or resetting a password and
-- deactivating an account add 1, so all older tokens stop working at once.
ALTER TABLE users ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS audit_logs_user_idx ON audit_logs (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS audit_logs_action_idx ON audit_logs (action, created_at DESC);
