import { formatPeso } from '../../utils/format';

// Tooltip used by every chart: a title line, then one row per series (colour chip + name + value).
export default function ChartTooltip({ active, payload, label, labelFormatter, valueFormatter = formatPeso }) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="min-w-40 rounded-xl bg-brand-900 px-3.5 py-2.5 text-xs text-white shadow-xl">
      <p className="mb-1.5 font-semibold text-gold-300">{labelFormatter ? labelFormatter(label) : label}</p>
      {payload.map((p) => (
        <p key={p.dataKey} className="flex items-center gap-2">
          <span className="inline-block h-2.5 w-2.5 rounded-[3px] ring-1 ring-white/60" style={{ background: p.color }} aria-hidden />
          <span className="text-brand-100/80">{p.name}</span>
          <span className="ml-auto pl-3 font-medium tabular-nums">{valueFormatter(p.value)}</span>
        </p>
      ))}
    </div>
  );
}
