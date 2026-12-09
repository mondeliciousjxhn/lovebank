import { Link } from 'react-router-dom';
import { formatPeso } from '../../utils/format';

// A short list of recent records. render(item) -> { to, main, sub, amount }
export default function ActivityList({ title, items, render, empty, icon: Icon }) {
  return (
    <section className="av-reveal min-w-0 rounded-2xl bg-white p-5 shadow dark:bg-slate-800" aria-label={title}>
      <div className="mb-3 flex items-center gap-2">
        {Icon && <Icon className="h-4 w-4 text-gold-600 dark:text-gold-300" strokeWidth={1.8} aria-hidden="true" />}
        <h2 className="font-semibold text-slate-900 dark:text-white">{title}</h2>
      </div>
      {items.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-200 py-6 text-center text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">{empty}</p>
      ) : (
        <ul className="-mx-2">
          {items.map((item, i) => {
            const r = render(item);
            return (
              <li key={i}>
                <Link to={r.to} className="group flex items-start justify-between gap-3 rounded-xl px-2 py-2.5 text-sm transition hover:bg-slate-50 dark:hover:bg-slate-700/40">
                  <span className="min-w-0">
                    <span className="block truncate font-medium text-slate-900 group-hover:text-brand-700 dark:text-slate-100 dark:group-hover:text-brand-200">{r.main}</span>
                    <span className="block truncate text-xs text-slate-500 dark:text-slate-400">{r.sub}</span>
                  </span>
                  {r.amount !== undefined && <span className="tabular shrink-0 font-semibold text-slate-800 dark:text-slate-100">{formatPeso(r.amount)}</span>}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
