import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';

// Shortcuts to existing pages. items: [{ to, label, description, icon, badge }]
// compact: one row of small links (the dashboard's top bar).
export default function QuickActions({ items, title = 'Quick actions', compact = false }) {
  if (compact) {
    return (
      <nav aria-label={title}>
        <ul className="flex flex-wrap gap-2">
          {items.map(({ to, label, icon: Icon, badge }) => (
            <li key={to}>
              <Link to={to} className="av-sheen inline-flex min-h-10 items-center gap-2 rounded-full border border-white/80 bg-white/55 px-3.5 py-2 text-sm font-medium text-slate-800 shadow-[inset_0_1px_0_#fff] transition hover:border-brand-200 hover:bg-white/85 dark:border-white/[0.08] dark:bg-white/[0.05] dark:text-slate-100 dark:hover:border-brand-500">
                <Icon className="h-4 w-4 text-brand-600 dark:text-gold-300" strokeWidth={1.8} aria-hidden="true" />
                {label}
                {badge ? <span className="rounded-full bg-gold-400 px-1.5 text-[0.7rem] font-bold text-brand-900">{badge}</span> : null}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    );
  }
  return (
    <section className="rounded-3xl av-glass p-5" aria-label={title}>
      <h2 className="mb-3 text-[0.7rem] font-semibold uppercase tracking-[0.18em] text-slate-500 dark:text-slate-400">{title}</h2>
      <ul className="grid gap-2 sm:grid-cols-2">
        {items.map(({ to, label, description, icon: Icon, badge }) => (
          <li key={to}>
            <Link
              to={to}
              className="av-sheen group flex h-full items-start gap-3 rounded-2xl border border-white/80 bg-white/55 p-3.5 shadow-[inset_0_1px_0_#fff,0_8px_20px_-14px_rgb(57_28_112/0.4)] transition duration-200 hover:-translate-y-0.5 hover:border-brand-200 hover:bg-white/80 dark:border-white/[0.08] dark:bg-white/[0.04] dark:shadow-[inset_0_1px_0_rgb(255_255_255/0.06)] dark:hover:border-brand-700 dark:hover:bg-white/[0.08]"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-brand-600 to-brand-900 text-gold-300 shadow-[inset_0_1px_0_rgb(255_255_255/0.25),0_6px_14px_-4px_rgb(57_28_112/0.55)] transition group-hover:-translate-y-px" aria-hidden="true">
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
