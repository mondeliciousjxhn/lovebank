-- Phase 18: undoes the "month for December" setting of migration 014.
--
-- December's two cutoffs open on 16 November and are due on 30 November again. A member may
-- pay them in any earlier month: that is recorded as an advance payment "for December".
-- Payments, receipts, the settings history and the audit log are not touched.
DELETE FROM system_settings
 WHERE setting_key IN ('december_month', 'december_month_from', 'december_month_before');

-- Every December whose 30 November has not passed yet, even if it already opened under the
-- chosen month. Older ones keep the dates they had.
UPDATE contribution_periods
   SET opens_on = make_date(year, 11, 16), due_date = make_date(year, 11, 30)
 WHERE month = 12 AND make_date(year, 11, 30) >= (NOW() AT TIME ZONE 'Asia/Manila')::date;

-- Those no longer count as missed, unless a Moderator marked them by hand.
UPDATE contributions c
   SET status = 'pending'
  FROM contribution_periods p
 WHERE p.id = c.contribution_period_id
   AND p.month = 12 AND make_date(p.year, 11, 30) >= (NOW() AT TIME ZONE 'Asia/Manila')::date
   AND c.status = 'no_contribution' AND c.actual_amount = 0 AND NOT c.status_overridden;
