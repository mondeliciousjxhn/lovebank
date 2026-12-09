import Logo, { Emblem, TAGLINE } from './Logo.jsx';

const PILLARS = [
  ['Contributions', 'Every cutoff tracked, every payment recorded.'],
  ['Loans', 'Clear terms, schedules and balances for each member.'],
  ['Reports', 'Reconciled summaries you can export and keep.'],
];

// Split screen for the sign-in pages: the brand panel on the left (hidden on phones, where a
// compact logo sits above the form instead) and the form on the right.
export default function AuthShell({ children }) {
  return (
    <div className="grid min-h-screen bg-slate-50 text-slate-900 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] dark:bg-slate-900 dark:text-slate-100">
      <aside className="av-lattice relative hidden overflow-hidden text-white lg:flex lg:flex-col lg:justify-between lg:p-12 xl:p-16">
        <Emblem className="pointer-events-none absolute -right-40 -bottom-40 h-[34rem] w-[34rem] opacity-[0.06]" variant="mono" />
        <div className="relative av-page"><div><Logo tone="onDark" size="md" /></div></div>
        <div className="relative max-w-md">
          <p className="text-[0.7rem] font-semibold uppercase tracking-[0.3em] text-gold-300">Financial cooperative</p>
          <p className="mt-5 font-display text-4xl leading-[1.12] font-medium tracking-tight xl:text-5xl" style={{ fontVariationSettings: '"opsz" 96' }}>
            Together in Value.
            <span className="block text-gold-300">Stronger in Growth.</span>
          </p>
          <div className="av-rule mt-8 w-24" />
          <dl className="mt-8 space-y-5">
            {PILLARS.map(([title, text]) => (
              <div key={title} className="flex gap-4">
                <span className="mt-1.5 h-2 w-2 shrink-0 rotate-45 bg-gold-300" aria-hidden="true" />
                <div>
                  <dt className="text-sm font-semibold">{title}</dt>
                  <dd className="text-sm text-brand-100/70">{text}</dd>
                </div>
              </div>
            ))}
          </dl>
        </div>
        <p className="relative text-xs text-brand-100/50">© {new Date().getFullYear()} Amity Velora</p>
      </aside>

      <section className="flex flex-col items-center justify-center px-5 py-10 sm:px-10">
        <div className="mb-10 lg:hidden"><Logo layout="stacked" size="lg" /></div>
        <div className="w-full max-w-[25rem]">{children}</div>
        <p className="mt-10 text-center text-xs text-slate-500 lg:hidden dark:text-slate-400">{TAGLINE}</p>
      </section>
    </div>
  );
}
