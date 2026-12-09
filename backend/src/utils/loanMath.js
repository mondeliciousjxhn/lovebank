// Loan calculations. Everything is in whole centavos (integers), never floating point.
const { lastDayOfMonth } = require('./dates');

const pad = (n) => String(n).padStart(2, '0');

// Interest rate as text, e.g. "3" or "2.5" or "1.125" (percent per month, up to 3 decimals).
const isValidRate = (value) => {
  const text = String(value);
  if (!/^\d{1,3}(\.\d{1,3})?$/.test(text)) return false;
  const n = Number(text);
  return n >= 0 && n <= 100;
};

// "2.5" -> 2500 (thousandths of a percent), exact.
function rateToMilli(rate) {
  const [whole, frac = ''] = String(rate).split('.');
  return Number(whole) * 1000 + Number((frac + '000').slice(0, 3));
}

const milliToRate = (milli) => (milli / 1000).toFixed(3).replace(/\.?0+$/, '') || '0';

// Rounds a / b to the nearest whole number, halves going up (both positive BigInts).
const divideRoundHalfUp = (a, b) => (a * 2n + b) / (2n * b);

// Flat interest per month on the principal:  principal x rate% x months.
// Example: 10,000.00 at 3% for 6 months = 300.00 x 6 = 1,800.00
function interestCents(principalCents, rate, termMonths, method) {
  if (method === 'none') return 0;
  const milli = BigInt(rateToMilli(rate));
  const value = divideRoundHalfUp(BigInt(principalCents) * milli * BigInt(termMonths), 100000n);
  return Number(value);
}

// Splits a total into `parts` equal pieces; the leftover centavos go on the last piece.
function splitEvenly(totalCents, parts) {
  const base = Math.floor(totalCents / parts);
  const pieces = Array(parts).fill(base);
  pieces[parts - 1] = totalCents - base * (parts - 1);
  return pieces;
}

// Same day of the month, `months` later. Days that do not exist move to the month's last day
// (Jan 31 + 1 month = Feb 28 or 29).
function addMonths(isoDate, months) {
  const [y, m, d] = isoDate.split('-').map(Number);
  const index = (m - 1) + months;
  const year = y + Math.floor(index / 12);
  const month = (index % 12) + 1;
  const day = Math.min(d, lastDayOfMonth(year, month));
  return `${year}-${pad(month)}-${pad(day)}`;
}

// The full quote for a loan.
function buildQuote({ principalCents, rate, termMonths, method, startDate }) {
  const effectiveRate = method === 'none' ? '0' : String(rate);
  const interest = interestCents(principalCents, effectiveRate, termMonths, method);
  const principals = splitEvenly(principalCents, termMonths);
  const interests = splitEvenly(interest, termMonths);
  const installments = principals.map((p, i) => ({
    installmentNumber: i + 1,
    dueDate: addMonths(startDate, i + 1),
    principalCents: p,
    interestCents: interests[i],
    amountCents: p + interests[i],
  }));
  return {
    principalCents,
    interestCents: interest,
    totalCents: principalCents + interest,
    rate: effectiveRate,
    method,
    termMonths,
    installments,
    dueDate: installments[installments.length - 1].dueDate,
  };
}

// Works out how much of each instalment is covered, oldest first.
//   creditCents  = valid payments + valid adjustments that reduce the balance
//   chargeCents  = valid adjustments that increase the balance (added to the last instalment)
// Returns each instalment with paid / remaining / status:
//   paid, partial, pending (not yet due), overdue (past due and not fully covered)
function allocate(installments, { creditCents, chargeCents, today }) {
  let left = creditCents;
  return installments.map((inst, i) => {
    const isLast = i === installments.length - 1;
    const dueCents = inst.amountCents + (isLast ? chargeCents : 0);
    const paidCents = Math.max(Math.min(left, dueCents), 0);
    left -= paidCents;
    const remainingCents = dueCents - paidCents;
    let status;
    if (remainingCents <= 0) status = 'paid';
    else if (inst.dueDate < today) status = 'overdue';
    else if (paidCents > 0) status = 'partial';
    else status = 'pending';
    return { ...inst, dueCents, paidCents, remainingCents, status };
  });
}

// The one place that decides a released loan's status.
function deriveLoanStatus({ balanceCents, creditCents, allocated }) {
  if (balanceCents <= 0) return 'fully_paid';
  if (allocated.some((a) => a.status === 'overdue')) return 'overdue';
  if (creditCents > 0) return 'partially_paid';
  return 'released';
}

module.exports = {
  isValidRate,
  rateToMilli,
  milliToRate,
  interestCents,
  splitEvenly,
  addMonths,
  buildQuote,
  allocate,
  deriveLoanStatus,
};
