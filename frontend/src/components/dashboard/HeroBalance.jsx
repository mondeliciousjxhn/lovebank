import { Emblem } from '../brand/Logo.jsx';

// The main figure of a dashboard on the brand surface, with up to three supporting figures.
// Each label <p> is directly followed by its value <p> (tests and screen readers rely on it).
export default function HeroBalance({ label, value, hint, metrics = [], footer }) {
  return (
    <section className="av-lattice relative overflow-hidden rounded-3xl p-6 text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.14),0_24px_50px_-20px_rgb(37_16_71/0.6)] ring-1 ring-white/10 sm:p-8" aria-label={label}>
      <span className="pointer-events-none absolute -left-24 -top-24 h-64 w-64 rounded-full bg-brand-500/30 blur-3xl" aria-hidden="true" />
      <span className="pointer-events-none absolute -bottom-28 right-10 h-56 w-56 rounded-full bg-gold-300/15 blur-3xl" aria-hidden="true" />
      <Emblem variant="mono" className="pointer-events-none absolute -right-16 -top-10 h-64 w-64 text-white opacity-[0.05]" />
      <div className="relative">
        <p className="text-[0.7rem] font-semibold uppercase tracking-[0.22em] text-gold-300">{label}</p>
        <p className="tabular mt-3 font-display text-4xl font-medium tracking-tight sm:text-5xl" style={{ fontVariationSettings: '"opsz" 96' }}>{value}</p>
        {hint && <p className="mt-2 text-sm text-brand-100/70">{hint}</p>}
      </div>
      {metrics.length > 0 && (
        <dl className="relative mt-7 grid gap-4 border-t border-white/10 pt-5 sm:grid-cols-3">
          {metrics.map((m) => (
            <div key={m.label}>
              <p className="text-[0.65rem] font-semibold uppercase tracking-[0.14em] text-brand-100/60">{m.label}</p>
              <p className="tabular mt-1 text-lg font-semibold">{m.value}</p>
              {m.hint && <p className="text-xs text-brand-100/55">{m.hint}</p>}
            </div>
          ))}
        </dl>
      )}
      {footer && <div className="relative mt-5">{footer}</div>}
    </section>
  );
}
