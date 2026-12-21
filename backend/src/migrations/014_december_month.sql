-- Phase 16: the month in which December's two cutoffs are paid.
--
-- December's 1st cutoff is due with the 1st cutoff of the chosen month (the 15th), and its 2nd
-- cutoff with the 2nd one (the end of that month). Before, both were due on 30 November.
-- A change can start with the next cycle: "december_month" counts from the cycle year in
-- "december_month_from"; earlier cycles use "december_month_before".
INSERT INTO system_settings (setting_key, setting_value, description) VALUES
  ('december_month', '11', 'Month (1 to 11) in which December''s cutoffs are paid'),
  ('december_month_from', '2000', 'First cycle year that uses december_month'),
  ('december_month_before', '11', 'Month used by the cycles before december_month_from');

-- December cutoffs that already exist (from advance payments) but have not opened yet follow
-- the new rule. Opened and past ones keep the dates they had.
UPDATE contribution_periods
   SET opens_on = make_date(year, 11, CASE WHEN cutoff_number = 1 THEN 1 ELSE 16 END),
       due_date = make_date(year, 11, CASE WHEN cutoff_number = 1 THEN 15 ELSE 30 END)
 WHERE month = 12 AND opens_on > (NOW() AT TIME ZONE 'Asia/Manila')::date;
