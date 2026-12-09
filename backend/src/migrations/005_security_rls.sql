-- Supabase exposes public tables through its own API. Row-level security with no
-- policies blocks that route. The backend still works because it connects as the owner.
ALTER TABLE users                 ENABLE ROW LEVEL SECURITY;
ALTER TABLE members               ENABLE ROW LEVEL SECURITY;
ALTER TABLE member_head_history   ENABLE ROW LEVEL SECURITY;
ALTER TABLE system_settings       ENABLE ROW LEVEL SECURITY;
ALTER TABLE setting_history       ENABLE ROW LEVEL SECURITY;
ALTER TABLE contribution_periods  ENABLE ROW LEVEL SECURITY;
ALTER TABLE contributions         ENABLE ROW LEVEL SECURITY;
ALTER TABLE contribution_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE loans                 ENABLE ROW LEVEL SECURITY;
ALTER TABLE loan_payments         ENABLE ROW LEVEL SECURITY;
ALTER TABLE loan_adjustments      ENABLE ROW LEVEL SECURITY;
ALTER TABLE cash_transactions     ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs            ENABLE ROW LEVEL SECURITY;
