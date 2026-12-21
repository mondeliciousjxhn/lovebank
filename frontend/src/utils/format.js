// Philippine Peso, e.g. ₱2,000.00
export const formatPeso = (value) =>
  new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(Number(value || 0));

// For DATE values that arrive as 'YYYY-MM-DD' (no time zone shifting).
export function formatDate(value) {
  if (!value) return '—';
  const [y, m, d] = String(value).slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-PH', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

// For timestamps (shown in Philippine time).
export const formatDateTime = (value) =>
  value ? new Date(value).toLocaleString('en-PH', { timeZone: 'Asia/Manila' }) : '—';

export const fullName = (m) => [m.first_name, m.middle_name, m.last_name].filter(Boolean).join(' ');

export const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export const CUTOFF_LABELS = { 1: '15th', 2: 'End of month' };

// e.g. "Nov 15, 2027 (15th)". December's cutoffs are due in an earlier month:
// "Dec 15, 2027 (15th) · due Nov 15, 2027".
export const periodLabel = (p) => `${formatDate(p.cutoff_date)} (${CUTOFF_LABELS[p.cutoff_number]})`
  + (p.due_date && p.due_date !== p.cutoff_date ? ` · due ${formatDate(p.due_date)}` : '');


export const METHOD_LABELS = {
  cash: 'Cash',
  gcash: 'GCash',
  maya: 'Maya',
  bank_transfer: 'Bank transfer',
  other: 'Other',
  payout_deduction: 'Deducted from payout',
};

// Today's date in the Philippines as YYYY-MM-DD (for date inputs).
export const todayManila = () =>
  new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });

export const INTEREST_METHOD_LABELS = { flat: 'Flat, per month', none: 'No interest' };

// e.g. "3% per month" or "No interest"
export const interestLabel = (method, rate) =>
  method === 'none' ? 'No interest' : `${Number(rate)}% per month (flat)`;
