import ChartCard, { DataTable } from '../charts/ChartCard.jsx';
import TrendChart from '../charts/TrendChart.jsx';
import { METHOD_COLORS, monthLabel, shortMonth } from '../charts/chartUtils';
import { formatPeso, METHOD_LABELS } from '../../utils/format';

const label = (method) => (method === 'other' ? 'Other (old records)' : METHOD_LABELS[method]);

// Phase 19: money received (contributions and loan repayments) per payment method.
export default function MoneyByMethod({ moneyIn, monthName }) {
  const { methods, totals, monthly } = moneyIn;
  const series = methods.map((m) => ({ key: m.method, name: label(m.method), color: METHOD_COLORS[m.method] }));
  const empty = Number(totals.all_time) === 0;
  return (
    <section aria-label="Money received by payment method" data-testid="money-by-method" className="space-y-4">
      <div>
        <h2 className="text-[0.7rem] font-semibold uppercase tracking-[0.18em] text-slate-500 dark:text-slate-400">Money received by payment method</h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">Contributions and loan repayments, by the method recorded on each payment. Voided payments are left out.</p>
      </div>
      <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {methods.map((m) => (
          <li key={m.method} className="@container relative min-w-0 overflow-hidden rounded-2xl av-glass p-5" data-testid={`method-${m.method}`}>
            <p className="flex items-center gap-2 text-[0.6875rem] font-semibold uppercase tracking-[0.08em] text-slate-500 dark:text-slate-400">
              <span className="inline-block h-2.5 w-2.5 rounded-[3px]" style={{ background: METHOD_COLORS[m.method] }} aria-hidden />
              {label(m.method)}
            </p>
            <p className="tabular mt-2 font-display text-xl font-semibold tracking-tight text-brand-900 @[12.5rem]:text-[1.6rem] dark:text-white">{formatPeso(m.this_month)}</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">{monthName}</p>
            <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 border-t border-slate-200/70 pt-3 text-xs dark:border-white/10">
              <dt className="text-slate-500 dark:text-slate-400">Contributions</dt><dd className="tabular text-right">{formatPeso(m.contributions_this_month)}</dd>
              <dt className="text-slate-500 dark:text-slate-400">Loan repayments</dt><dd className="tabular text-right">{formatPeso(m.repayments_this_month)}</dd>
              <dt className="text-slate-500 dark:text-slate-400">Last month</dt><dd className="tabular text-right">{formatPeso(m.last_month)}</dd>
              <dt className="text-slate-500 dark:text-slate-400">All time</dt><dd className="tabular text-right font-medium">{formatPeso(m.all_time)}</dd>
            </dl>
          </li>
        ))}
      </ul>
      <ChartCard
        title="Money received per month, by method"
        subtitle={`Last 12 months. ${monthName}: ${formatPeso(totals.this_month)} in total.`}
        legend={series.map((s) => ({ label: s.name, color: s.color }))}
        empty={empty ? 'No payments received yet.' : null}
        table={<DataTable rows={monthly} columns={[
          { key: 'month', label: 'Month', format: monthLabel },
          ...series.map((s) => ({ key: s.key, label: s.name, right: true, format: formatPeso })),
          { key: 'total', label: 'Total', right: true, format: (_, r) => formatPeso(series.reduce((t, s) => t + Number(r[s.key]), 0)) },
        ]} />}
      >
        <TrendChart kind="bar" stacked data={monthly} xKey="month" xFormatter={shortMonth} tooltipLabel={monthLabel} series={series} />
      </ChartCard>
    </section>
  );
}
