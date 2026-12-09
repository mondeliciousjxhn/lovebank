-- The date from which a member owes contributions. Cutoff records are only generated
-- for cutoffs on or after this date. It is set again when a member is reactivated, so
-- the months they were inactive are not billed.
ALTER TABLE members ADD COLUMN contribution_start_date DATE;
UPDATE members SET contribution_start_date = date_registered;
ALTER TABLE members ALTER COLUMN contribution_start_date SET NOT NULL;
ALTER TABLE members
  ALTER COLUMN contribution_start_date SET DEFAULT ((NOW() AT TIME ZONE 'Asia/Manila')::date);
