import { formatPeso } from '../../utils/format';

// Shows: Heads x value per Head = expected per cutoff, and the monthly total (2 cutoffs).
export default function ContributionSummary({ contribution }) {
  const { heads, headValue, perCutoff, monthly } = contribution;
  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-600 dark:text-slate-300">
        {heads} {heads === 1 ? 'Head' : 'Heads'} × {formatPeso(headValue)} per Head ={' '}
        <span className="font-semibold">{formatPeso(perCutoff)}</span> per cutoff
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-900">
          <p className="text-xs uppercase text-slate-500 dark:text-slate-400">Expected per cutoff</p>
          <p className="mt-1 text-xl font-bold">{formatPeso(perCutoff)}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">15th and end of month</p>
        </div>
        <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-900">
          <p className="text-xs uppercase text-slate-500 dark:text-slate-400">Expected monthly</p>
          <p className="mt-1 text-xl font-bold">{formatPeso(monthly)}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">{formatPeso(perCutoff)} × 2 cutoffs</p>
        </div>
      </div>
    </div>
  );
}
