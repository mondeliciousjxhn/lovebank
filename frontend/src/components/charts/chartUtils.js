import { MONTHS } from '../../utils/format';

// 'YYYY-MM' -> 'Dec 2026'
export const monthLabel = (ym) => `${MONTHS[Number(ym.slice(5, 7)) - 1].slice(0, 3)} ${ym.slice(0, 4)}`;
// 'YYYY-MM' -> 'Dec'
export const shortMonth = (ym) => MONTHS[Number(ym.slice(5, 7)) - 1].slice(0, 3);

// Compact peso for axis ticks: ₱1.2k, ₱15k, ₱1.5M
export function compactPeso(value) {
  const n = Number(value || 0);
  const abs = Math.abs(n);
  if (abs >= 1e6) return `₱${(n / 1e6).toFixed(abs >= 1e7 ? 0 : 1)}M`;
  if (abs >= 1e3) return `₱${(n / 1e3).toFixed(abs >= 1e4 ? 0 : 1)}k`;
  return `₱${n}`;
}

export const SERIES = ['var(--series-1)', 'var(--series-2)', 'var(--series-3)', 'var(--series-4)'];

// Phase 19: each payment method keeps its own colour wherever it appears.
export const METHOD_COLORS = {
  cash: SERIES[0], gcash: SERIES[1], maribank: SERIES[2], bank_transfer: SERIES[3], other: 'var(--series-other)',
};
