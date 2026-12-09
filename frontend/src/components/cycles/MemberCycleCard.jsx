import { formatPeso, formatDate } from '../../utils/format';
import { cardClass } from '../../utils/styles';
import VoucherButton from './VoucherButton.jsx';

// The member's own year-end estimate for the current cycle, and their past payouts.
export default function MemberCycleCard({ cycle }) {
  if (!cycle) return null;
  const e = cycle.estimate;
  const rows = e ? [
    ['Contributed this cycle', formatPeso(e.contributed)],
    [`Interest share (${e.heads} head${e.heads === 1 ? '' : 's'})`, formatPeso(e.interest_share)],
    ['Less: loan balance', Number(e.loan_deduction) > 0 ? `- ${formatPeso(e.loan_deduction)}` : formatPeso(0)],
  ] : [];
  return (
    <section className={cardClass} aria-label="Year-end payout" data-testid="member-cycle">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold">Year-end payout · {cycle.cycle_year}</h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">Cycle ends {formatDate(cycle.end_date)}</p>
      </div>
      {e ? (
        <>
          <dl className="mt-3 divide-y divide-slate-100 text-sm dark:divide-slate-700">
            {rows.map(([label, value]) => (
              <div key={label} className="flex justify-between py-1.5">
                <dt className="text-slate-500 dark:text-slate-400">{label}</dt><dd className="font-medium">{value}</dd>
              </div>
            ))}
            <div className="flex justify-between py-2">
              <dt className="font-semibold">Estimated payout</dt>
              <dd className="text-lg font-semibold text-brand-700 dark:text-brand-300">{formatPeso(e.expected_payout)}</dd>
            </div>
          </dl>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            An estimate from today&apos;s figures. It changes as members pay and borrow until the cycle closes.
            {Number(e.loan_balance) > Number(e.loan_deduction) && ' Your loan is bigger than your payout: the rest stays as an open loan.'}
          </p>
        </>
      ) : (
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">No contribution records in this cycle yet.</p>
      )}
      {cycle.payouts.length > 0 && (
        <div className="mt-4 border-t border-slate-100 pt-3 dark:border-slate-700">
          <h3 className="text-sm font-semibold">Past payouts</h3>
          <ul className="mt-1 space-y-1 text-sm">
            {cycle.payouts.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2">
                <span>{p.cycle_year} cycle: <span className="font-medium">{formatPeso(p.net_payout)}</span>
                  {Number(p.loan_deduction) > 0 && <span className="text-xs text-slate-500 dark:text-slate-400"> (after {formatPeso(p.loan_deduction)} loan)</span>}
                  {p.is_void && <span className="ml-1 text-xs font-semibold text-red-600">VOID</span>}
                </span>
                <VoucherButton payout={p} mine />
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
