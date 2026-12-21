// Phase 16: the month in which December's two cutoffs are paid (January to November).
// Its 1st cutoff is due with that month's 1st cutoff, its 2nd with that month's 2nd.
const AppError = require('../utils/AppError');
const { withTransaction } = require('../utils/transaction');
const { getToday } = require('../utils/dbTime');
const { openDate, dueDate, cycleYearOf } = require('../utils/dates');
const settingsModel = require('../models/settingsModel');
const { logAudit } = require('./auditService');

const KEY = 'december_month';
const KEY_FROM = 'december_month_from';
const KEY_BEFORE = 'december_month_before';
const GENERATION_LOCK = 412001;
const MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];

// Returns a function: cycle year -> the month in which that year's December cutoffs are paid.
async function decemberMonths(client) {
  const month = Number(await settingsModel.getValue(KEY, client)) || 11;
  const from = Number(await settingsModel.getValue(KEY_FROM, client)) || 2000;
  const before = Number(await settingsModel.getValue(KEY_BEFORE, client)) || 11;
  return (year) => (year >= from ? month : before);
}

// The first cycle a change to `month` would apply to: the running one while December has not
// opened yet and the month's 15th has not passed, so that nobody is late from the start.
function firstCycleFor(month, { today, year, runningMonth }) {
  const decemberOpened = openDate(year, 12, 1, runningMonth) <= today;
  const inTime = today <= dueDate(year, 12, 1, month);
  return !decemberOpened && inTime ? year : year + 1;
}

async function state(client) {
  const today = await getToday(client);
  const first = Number(await settingsModel.getValue('cycle_start_year', client)) || 2027;
  const year = Math.max(cycleYearOf(today), first);
  const monthOf = await decemberMonths(client);
  return { today, year, monthOf, runningMonth: monthOf(year), nextMonth: monthOf(year + 1) };
}

async function getDecember(client) {
  const s = await state(client);
  return {
    cycleYear: s.year,
    month: s.runningMonth,
    nextMonth: s.nextMonth, // differs from month when a change is waiting for the next cycle
    options: MONTHS.map((month) => ({
      month, fromCycle: month === s.runningMonth ? s.year : firstCycleFor(month, s),
    })),
  };
}

async function changeDecemberMonth(month, actor, ip) {
  await withTransaction(async (client) => {
    // The same lock as the automatic generation, so no cutoff is created with the old dates meanwhile.
    await client.query('SELECT pg_advisory_xact_lock($1)', [GENERATION_LOCK]);
    const s = await state(client);
    if (month === s.nextMonth) throw new AppError('That month is already set.', 400, 'NO_CHANGE');
    // Going back to the running month only cancels a change that was waiting for the next cycle.
    const from = month === s.runningMonth ? s.year : firstCycleFor(month, s);

    await settingsModel.setValue(client, { key: KEY, value: String(month), changedBy: actor.id });
    await settingsModel.setValue(client, { key: KEY_FROM, value: String(from), changedBy: actor.id });
    await settingsModel.setValue(client, { key: KEY_BEFORE, value: String(s.runningMonth), changedBy: actor.id });

    // Records made early by an advance payment get the new dates too, unless they already opened.
    const { rows } = await client.query(
      'SELECT id, year, cutoff_number FROM contribution_periods WHERE month = 12 AND year >= $1 AND opens_on > $2::date',
      [from, s.today]
    );
    for (const p of rows) {
      await client.query('UPDATE contribution_periods SET opens_on = $1, due_date = $2 WHERE id = $3',
        [openDate(p.year, 12, p.cutoff_number, month), dueDate(p.year, 12, p.cutoff_number, month), p.id]);
    }
    await logAudit(
      {
        userId: actor.id,
        action: 'change_december_month',
        module: 'settings',
        oldValues: { december_month: s.nextMonth },
        newValues: { december_month: month, from_cycle: from },
        ip,
      },
      client
    );
  });
}

module.exports = { decemberMonths, firstCycleFor, getDecember, changeDecemberMonth };
