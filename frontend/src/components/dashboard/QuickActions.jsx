import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';

// Shortcuts to existing pages. items: [{ to, label, description, icon, badge }]
export default function QuickActions({ items, title = 'Quick actions' }) {
  return (
    <section className="rounded-3xl bg-white p-5 shadow dark:bg-slate-800" aria-label={title}>
      <h2 className="mb-3 text-[0.7rem] font-semibold uppercase tracking-[0.18em] text-slate-500 dark:text-slate-400">{title}</h2>
      <ul className="grid gap-2 sm:grid-cols-2">
        {items.map(({ to, label, description, icon: Icon, badge }) => (
          <li key={to}>
            <Link
              to={to}
              className="group flex h-full items-start gap-3 rounded-2xl border border-slate-200 p-3.5 transition duration-200 hover:-translate-y-0.5 hover:border-brand-200 hover:bg-brand-50/60 dark:border-slate-700 dark:hover:border-brand-700 dark:hover:bg-slate-700/40"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-800 text-gold-300 transition group-hover:bg-brand-900 dark:bg-brand-700" aria-hidden="true">
                <Icon className="h-5 w-5" strokeWidth={1.8} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                  {label}
                  {badge ? <span className="rounded-full bg-gold-400 px-1.5 text-[0.7rem] font-bold text-brand-900">{badge}</span> : null}
                </span>
                {description && <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">{description}</span>}
              </span>
              <ArrowUpRight className="h-4 w-4 shrink-0 text-slate-400 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-brand-600" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
