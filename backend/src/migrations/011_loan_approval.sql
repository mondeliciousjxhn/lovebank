-- Phase 12: loan approval workflow.
--
-- When the "loan_approval_required" setting is on, a loan registered by staff stays "pending"
-- until an Admin or Moderator approves it (status "approved"); only then can it be released.
-- approved_by already exists; this adds the time of the approval.
ALTER TABLE loans ADD COLUMN approved_at TIMESTAMPTZ;

-- Approved by and approved at are always filled in together.
UPDATE loans SET approved_at = updated_at WHERE approved_by IS NOT NULL AND approved_at IS NULL;
ALTER TABLE loans
  ADD CONSTRAINT loans_approval_fields_together
    CHECK ((approved_by IS NULL) = (approved_at IS NULL));

-- The Approvals page lists pending loans, oldest first.
CREATE INDEX loans_pending_idx ON loans (created_at) WHERE status = 'pending';

-- The setting exists since Phase 1 (off). Make sure it is there on every database.
INSERT INTO system_settings (setting_key, setting_value, description)
VALUES ('loan_approval_required', 'false', 'Require approval before a loan can be released')
ON CONFLICT (setting_key) DO NOTHING;
