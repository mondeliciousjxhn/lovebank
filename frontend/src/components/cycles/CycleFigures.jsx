import { Link } from 'react-router-dom';
import { Landmark, Percent, Layers, Wallet, HandCoins, Coins, PiggyBank, Gem } from 'lucide-react';
import { formatPeso, formatDate } from '../../utils/format';
import SummaryCard from '../common/SummaryCard.jsx';

// "This cycle" on the staff dashboard (Admin and Moderator).
export default function CycleFigures({ cycle }) {
  if (!cycle) return null;
  return (
    <section aria-label="This cycle" data-testid="cycle-figures" className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-[0.7rem] font-semibold uppercase tracking-[0.18em] text-slate-500 dark:text-slate-400">
            This cycle · {cycle.cycle_year}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {formatDate(cycle.start_date)} to {formatDate(cycle.end_date)}. {cycle.loans_from
              ? `Loans released from ${formatDate(cycle.loans_from)}.`
              : `Loans released up to ${formatDate(cycle.loans_to)}.`}
          </p>
        </div>
        <Link to={`/cycles/payout?year=${cycle.cycle_year}`} className="text-sm font-medium text-brand-600 underline-offset-4 hover:underline dark:text-brand-300">
          Year-end payout
        </Link>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard label="Total Loans of the Members" value={formatPeso(cycle.total_loans)} hint={`${cycle.loans_count} loan(s), principal`} icon={Landmark} />
        <SummaryCard label="Total Income Interest" value={formatPeso(cycle.total_interest)} hint="Interest on this cycle's loans" icon={Percent} />
        <SummaryCard label="Total Loans & Interest" value={formatPeso(cycle.total_loans_interest)} icon={Layers} />
        <SummaryCard label="Balance" value={formatPeso(cycle.loan_balance)} hint="Still owed on this cycle's loans" icon={Wallet} accent="amber" />
        <SummaryCard label="Paid Total Loan" value={formatPeso(cycle.loans_paid)} hint="Repaid on this cycle's loans" icon={HandCoins} />
        <SummaryCard label="Cash on Hand" value={formatPeso(cycle.cash_on_hand)} hint="Cash ledger balance" icon={Coins} />
        <SummaryCard label="Total Contributions" value={formatPeso(cycle.total_contributions)} hint={`${cycle.total_heads} head(s)`} icon={PiggyBank} />
        <SummaryCard label="Dividend per Head" value={formatPeso(cycle.dividend_per_head)} hint="(Contributions + interest) ÷ heads" icon={Gem} accent="brand" />
      </div>
    </section>
  );
}
