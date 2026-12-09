import { useState } from 'react';
import { cardClass } from '../../utils/styles';

// A titled chart box with a legend and a "Chart / Table" switch.
// The table is the accessible view of the same numbers.
export default function ChartCard({ title, subtitle, legend = [], table, children, empty }) {
  const [view, setView] = useState('chart');
  const tabCls = (on) =>
    `rounded-lg px-3 py-1 text-xs font-semibold transition ${on
      ? 'bg-white text-brand-800 shadow-sm dark:bg-slate-700 dark:text-white'
      : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'}`;
  return (
    <section className={`${cardClass} av-reveal min-w-0`} aria-label={title}>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold text-slate-900 dark:text-white">{title}</h2>
          {subtitle && <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>}
        </div>
        {table && !empty && (
          <div className="flex gap-0.5 rounded-xl bg-slate-100 p-0.5 dark:bg-slate-900" role="group" aria-label={`${title} view`}>
            <button type="button" className={tabCls(view === 'chart')} onClick={() => setView('chart')}>Chart</button>
            <button type="button" className={tabCls(view === 'table')} onClick={() => setView('table')}>Table</button>
          </div>
        )}
      </div>
      {legend.length > 1 && view === 'chart' && !empty && (
        <ul className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-xs font-medium text-slate-600 dark:text-slate-300">
          {legend.map((l) => (
            <li key={l.label} className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-[3px]" style={{ background: l.color }} aria-hidden />
              {l.label}
            </li>
          ))}
        </ul>
      )}
      {empty ? (
        <p className="rounded-xl border border-dashed border-slate-200 py-10 text-center text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">{empty}</p>
      ) : view === 'chart' ? children : (
        <div className="max-h-72 overflow-auto">{table}</div>
      )}
    </section>
  );
}

// Simple table for the "Table" view.
export function DataTable({ columns, rows }) {
  return (
    <table className="w-full text-sm" data-no-stack>
      <thead>
        <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500 dark:border-slate-700 dark:text-slate-400">
          {columns.map((c) => <th key={c.key} className={`py-1.5 pr-3 ${c.right ? 'text-right' : ''}`}>{c.label}</th>)}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i} className="border-b border-slate-100 dark:border-slate-700/60">
            {columns.map((c) => (
              <td key={c.key} className={`py-1.5 pr-3 ${c.right ? 'text-right tabular-nums' : ''}`}>
                {c.format ? c.format(r[c.key], r) : r[c.key]}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
