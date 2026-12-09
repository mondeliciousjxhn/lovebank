import { statusLabel } from '../common/StatusBadge';

// Count per status as labelled horizontal bars (one colour; the label names the status).
export default function StatusBars({ rows, order }) {
  const sorted = [...rows].sort((a, b) => {
    const ia = order ? order.indexOf(a.status) : 0;
    const ib = order ? order.indexOf(b.status) : 0;
    return ia - ib || b.count - a.count;
  });
  const total = sorted.reduce((s, r) => s + r.count, 0);
  const max = Math.max(1, ...sorted.map((r) => r.count));
  return (
    <ul className="space-y-2.5">
      {sorted.map((r) => (
        <li key={r.status} title={`${statusLabel(r.status)}: ${r.count}`}>
          <div className="mb-0.5 flex justify-between text-sm">
            <span>{statusLabel(r.status)}</span>
            <span className="tabular-nums text-slate-600 dark:text-slate-300">
              {r.count}
              <span className="ml-1 text-xs text-slate-400">({total ? Math.round((r.count / total) * 100) : 0}%)</span>
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-700">
            <div className="h-2 rounded-full transition-[width] duration-700 ease-out" style={{ width: `${(r.count / max) * 100}%`, background: 'var(--series-1)' }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
