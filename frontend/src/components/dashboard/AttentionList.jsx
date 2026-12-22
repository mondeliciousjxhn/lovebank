import { Link } from 'react-router-dom';
import { ArrowUpRight, CheckCircle2 } from 'lucide-react';

// Everything that needs someone to act, in one list. Items with nothing waiting are hidden.
// items: [{ label, count, hint, to, urgent }]
export default function AttentionList({ items }) {
  const open = items.filter((i) => i.count > 0);
  return (
    <section className="rounded-3xl av-glass p-5" aria-label="Needs attention" data-testid="needs-attention">
      <h2 className="mb-3 text-[0.7rem] font-semibold uppercase tracking-[0.18em] text-slate-500 dark:text-slate-400">Needs attention</h2>
      {open.length === 0 ? (
        <p className="flex items-center gap-2 rounded-xl border border-dashed border-slate-200 px-3 py-6 text-sm text-slate-600 dark:border-slate-700 dark:text-slate-300">
          <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden /> All clear. Nothing needs action.
        </p>
      ) : (
        <ul className="-mx-2">
          {open.map((i) => (
            <li key={i.label}>
              <Link to={i.to} className="group flex items-center gap-3 rounded-xl px-2 py-2.5 text-sm transition hover:bg-white/60 dark:hover:bg-white/[0.06]">
                <span className={`tabular flex h-9 min-w-9 items-center justify-center rounded-lg px-2 font-semibold ${i.urgent
                  ? 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200'
                  : 'bg-gold-100 text-gold-800 dark:bg-gold-900/30 dark:text-gold-200'}`}>{i.count}</span>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium text-slate-900 dark:text-white">{i.label}</span>
                  {i.hint && <span className="block truncate text-xs text-slate-500 dark:text-slate-400">{i.hint}</span>}
                </span>
                <ArrowUpRight className="h-4 w-4 shrink-0 text-slate-400 group-hover:text-brand-600" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
