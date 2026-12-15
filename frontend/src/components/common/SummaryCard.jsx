import { Link } from 'react-router-dom';

// A labelled figure. The label <p> is always directly followed by the value <p>.
// icon: optional lucide icon; to: makes the whole card a link; tone: colour for the value.
export default function SummaryCard({ label, value, tone = '', hint, icon: Icon, to, accent = 'gold' }) {
  const accents = {
    gold: 'from-gold-300/80',
    red: 'from-red-400/80',
    amber: 'from-gold-500/80',
    brand: 'from-brand-400/80',
  };
  const body = (
    <>
      <span className={`absolute inset-x-5 top-0 h-px bg-gradient-to-r ${accents[accent] || accents.gold} to-transparent`} aria-hidden="true" />
      {Icon && (
        <span className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-brand-800 text-gold-200 shadow-[inset_0_1px_0_rgb(255_255_255/0.3),0_6px_14px_-4px_rgb(91_52_196/0.55)]" aria-hidden="true">
          <Icon className="h-[1.1rem] w-[1.1rem]" strokeWidth={1.8} />
        </span>
      )}
      <p className={`text-[0.6875rem] font-semibold uppercase tracking-[0.08em] text-slate-500 dark:text-slate-400 ${Icon ? 'pr-11' : ''}`}>{label}</p>
      <p className={`tabular mt-2 break-words font-display text-xl leading-tight @[12.5rem]:text-[1.6rem] font-semibold tracking-tight text-brand-900 dark:text-white ${tone}`}>{value}</p>
      {hint && <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">{hint}</div>}
    </>
  );
  const cls = '@container relative block min-w-0 overflow-hidden rounded-2xl av-glass p-5';
  return to ? <Link to={to} className={`${cls} av-lift av-sheen`}>{body}</Link> : <div className={cls}>{body}</div>;
}
