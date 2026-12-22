import { useState } from 'react';
import ActivityList from './ActivityList.jsx';

// The recent-activity lists as tabs in one card. tabs: [{ key, label, ...ActivityList props }]
export default function RecentActivity({ tabs }) {
  const [current, setCurrent] = useState(tabs[0].key);
  const { key, ...tab } = tabs.find((t) => t.key === current);
  return (
    <section aria-label="Recent activity" data-testid="recent-activity" className="space-y-3">
      <h2 className="text-[0.7rem] font-semibold uppercase tracking-[0.18em] text-slate-500 dark:text-slate-400">Recent activity</h2>
      <div role="tablist" aria-label="Recent activity" className="flex flex-wrap gap-1 border-b border-slate-200 dark:border-slate-700">
        {tabs.map((t) => (
          <button key={t.key} type="button" role="tab" aria-selected={t.key === current} onClick={() => setCurrent(t.key)}
            className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${t.key === current
              ? 'border-gold-300 text-brand-800 dark:text-white'
              : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'}`}>
            {t.label}
          </button>
        ))}
      </div>
      <div role="tabpanel">
        <ActivityList key={key} title={tab.label} {...tab} />
      </div>
    </section>
  );
}
