// Cutoff date helpers. All dates are plain 'YYYY-MM-DD' text (no time zones involved).
const pad = (n) => String(n).padStart(2, '0');

const lastDayOfMonth = (year, month) => new Date(Date.UTC(year, month, 0)).getUTCDate();

// Cutoff 1 = the 15th. Cutoff 2 = the last day of the month (28, 29, 30 or 31).
function cutoffDate(year, month, cutoffNumber) {
  const day = cutoffNumber === 1 ? 15 : lastDayOfMonth(year, month);
  return `${year}-${pad(month)}-${pad(day)}`;
}

// A cutoff opens on the 1st (for the 15th) or the 16th (for the end-of-month cutoff).
// Records are generated when a cutoff opens, so the Head count and value saved on the
// record are the ones in effect during that half of the month.
// December's two cutoffs are collected with the 30 November cutoff, so they open on 16 November.
function openDate(year, month, cutoffNumber) {
  if (month === 12) return `${year}-11-16`;
  return `${year}-${pad(month)}-${cutoffNumber === 1 ? '01' : '16'}`;
}

// The day a cutoff must be paid by: its cutoff date, except December's two cutoffs, which are
// due on 30 November (three cutoffs are due that day).
function dueDate(year, month, cutoffNumber) {
  if (month === 12) return `${year}-11-30`;
  return cutoffDate(year, month, cutoffNumber);
}

// The cycle that contains a date: 1 January to 15 December. 16-31 December belongs to the
// next year's cycle.
function cycleYearOf(date) {
  const year = Number(date.slice(0, 4));
  return date.slice(5) > '12-15' ? year + 1 : year;
}

// Heads may be changed until this day (MM-DD) of a running cycle.
const HEADS_DEADLINE = '01-30';

function cycleRange(cycleYear) {
  return { start: `${cycleYear}-01-01`, end: `${cycleYear}-12-15` };
}

// Every {year, month} from the month of startDate up to the month of endDate.
function monthsBetween(startDate, endDate) {
  const months = [];
  let year = Number(startDate.slice(0, 4));
  let month = Number(startDate.slice(5, 7));
  const endYear = Number(endDate.slice(0, 4));
  const endMonth = Number(endDate.slice(5, 7));
  while (year < endYear || (year === endYear && month <= endMonth)) {
    months.push({ year, month });
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return months;
}

function isValidIsoDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

module.exports = {
  lastDayOfMonth, cutoffDate, openDate, dueDate, cycleYearOf, HEADS_DEADLINE, cycleRange, monthsBetween, isValidIsoDate,
};
