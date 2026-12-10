import { formatPeso, formatDate } from '../../utils/format';

// Phase 14: how much of a cycle's contributions a member has paid (advance payments included).
export default function CycleProgress({ progress, today, className = '' }) {
  if (!progress || Number(progress.cycle_total) <= 0) return null;
  const pct = Math.min(100, Math.round((Number(progress.paid) / Number(progress.cycle_total)) * 100));
  const ahead = progress.paid_up_to && progress.paid_up_to >= today;
  return (
    <div className={className} data-testid="cycle-progress">
      <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
        <p className="font-semibold text-slate-900 dark:text-white">{progress.cycle_year} cycle contributions</p>
        <p className="tabular text-slate-600 dark:text-slate-300">
          {formatPeso(progress.paid)} of {formatPeso(progress.cycle_total)} paid
        </p>
      </div>
      <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700" role="progressbar"
        aria-label={`${progress.cycle_year} cycle contributions paid`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
        <div className="h-full rounded-full bg-brand-600 dark:bg-brand-400" style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
        {pct}% · {progress.cutoffs} cutoffs × {formatPeso(progress.per_cutoff)}
        {ahead && <> · <span className="font-medium text-emerald-700 dark:text-emerald-300">Paid ahead up to {formatDate(progress.paid_up_to)}</span></>}
      </p>
    </div>
  );
}
