const { pool } = require('../config/db');
const settingsModel = require('../models/settingsModel');
const { getToday } = require('../utils/dbTime');
const { cutoffDate, openDate, dueDate, monthsBetween } = require('../utils/dates');
const { decemberMonths } = require('./decemberService');

// Creates the cutoff periods and one contribution record per active member per cutoff.
// It is safe to run as often as you like: records that already exist are never touched,
// so Head counts and values saved on earlier records never change.
//
//   - A cutoff is created once it has "opened" (the 1st for the 15th, the 16th for month end).
//   - A member only gets records for cutoffs on or after their contribution start date.
//   - Cutoffs whose due date already passed with nothing paid start as "No Contribution".
//   - Nothing is created for cutoffs before the first cycle ("cycle_start_year", 2027).
//   - December's cutoffs open and are due with the cutoffs of the chosen month (Phase 16).
//   - A member who pays in advance may already have records for future cutoffs (Phase 14).
async function ensureGenerated() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Only one generation runs at a time, even with several requests arriving together.
    await client.query('SELECT pg_advisory_xact_lock(412001)');

    const today = await getToday(client);
    const headValue = await settingsModel.getValue('head_value', client);
    const firstYear = Number(await settingsModel.getValue('cycle_start_year', client)) || 2027;
    const decemberMonth = await decemberMonths(client);
    // Up to December, because its cutoffs can open in any earlier month.
    const horizon = `${today.slice(0, 4)}-12-01`;

    let periodsCreated = 0;
    let contributionsCreated = 0;

    const earliest = await client.query(
      `SELECT MIN(contribution_start_date) AS earliest
         FROM members WHERE status = 'active' AND deleted_at IS NULL`
    );
    const earliestDate = earliest.rows[0].earliest;

    if (earliestDate) {
      for (const { year, month } of monthsBetween(earliestDate, horizon)) {
        if (year < firstYear) continue;
        for (const cutoffNumber of [1, 2]) {
          const opensOn = openDate(year, month, cutoffNumber, decemberMonth(year));
          if (opensOn > today) continue;
          const result = await client.query(
            `INSERT INTO contribution_periods (year, month, cutoff_number, cutoff_date, due_date, opens_on)
             VALUES ($1, $2, $3, $4, $5, $6)
             ON CONFLICT (year, month, cutoff_number) DO NOTHING`,
            [year, month, cutoffNumber, cutoffDate(year, month, cutoffNumber),
              dueDate(year, month, cutoffNumber, decemberMonth(year)), opensOn]
          );
          periodsCreated += result.rowCount;
        }
      }

      const inserted = await client.query(
        `INSERT INTO contributions
           (member_id, contribution_period_id, number_of_heads_snapshot,
            head_value_snapshot, expected_amount, status)
         SELECT m.id, p.id, m.number_of_heads, $1::numeric, m.number_of_heads * $1::numeric,
                CASE WHEN p.due_date < $2::date THEN 'no_contribution' ELSE 'pending' END
           FROM members m
           CROSS JOIN contribution_periods p
          WHERE m.status = 'active'
            AND m.deleted_at IS NULL
            AND p.cutoff_date >= m.contribution_start_date
            AND p.year >= $3
            -- A cutoff created early for one member's advance payment (Phase 14) is not
            -- given to everyone else until it opens.
            AND p.opens_on <= $2::date
         ON CONFLICT (member_id, contribution_period_id) DO NOTHING`,
        [headValue, today, firstYear]
      );
      contributionsCreated = inserted.rowCount;
    }

    // Pending records whose due date has now passed with nothing paid become "No Contribution".
    const updated = await client.query(
      `UPDATE contributions c
          SET status = 'no_contribution'
         FROM contribution_periods p
        WHERE p.id = c.contribution_period_id
          AND c.status = 'pending'
          AND c.actual_amount = 0
          AND p.due_date < $1::date`,
      [today]
    );

    await client.query('COMMIT');
    return { periodsCreated, contributionsCreated, statusesUpdated: updated.rowCount };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

module.exports = { ensureGenerated };
