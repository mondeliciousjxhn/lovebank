import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarClock, HandCoins, Send, ArrowLeftRight, History, UserRound, PiggyBank, CircleSlash, CircleDashed, Wallet, Landmark } from 'lucide-react';
import { getMemberDashboard } from '../../services/dashboardApi';
import { getErrorMessage } from '../../utils/errors';
import { formatPeso, formatDate, fullName, CUTOFF_LABELS } from '../../utils/format';
import { PageSkeleton } from '../../components/common/Skeleton.jsx';
import HeroBalance from '../../components/dashboard/HeroBalance.jsx';
import QuickActions from '../../components/dashboard/QuickActions.jsx';
import SummaryCard from '../../components/common/SummaryCard.jsx';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import ChartCard, { DataTable } from '../../components/charts/ChartCard.jsx';
import TrendChart from '../../components/charts/TrendChart.jsx';
import Crystals from '../../components/dashboard/Crystals.jsx';
import StatusBars from '../../components/charts/StatusBars.jsx';
import { monthLabel, shortMonth, SERIES } from '../../components/charts/chartUtils';
import CycleProgress from '../../components/contributions/CycleProgress.jsx';

const pesoCol = (key, label) => ({ key, label, right: true, format: formatPeso });

export default function MemberDashboard() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    getMemberDashboard().then(setData).catch((err) => setError(getErrorMessage(err)));
  }, []);

  if (error) return <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-900/25 dark:text-red-200">{error}</p>;
  if (!data) return <PageSkeleton />;

  const { member: m, contribution, cards: c, nextCutoff, nextInstallment, charts } = data;
  const monthlySeries = [
    { key: 'expected', name: 'Expected', color: SERIES[0] },
    { key: 'paid', name: 'Paid', color: SERIES[1] },
  ];
  const hasLoans = Number(c.total_loan_received) > 0;
  const remaining = Math.max(0, Number(nextCutoff.expected) - Number(nextCutoff.paid));

  const actions = [
    { to: '/my/loans/apply', label: 'Apply for a loan', description: 'Send a request to the officers', icon: Send },
    { to: '/my/transactions', label: 'My transactions', description: 'Every payment and release', icon: ArrowLeftRight },
    { to: '/my/contributions/history', label: 'Contribution history', description: 'All your payments', icon: History },
    { to: '/profile', label: 'My profile', description: 'Your details and login', icon: UserRound },
  ];
  const panel = 'relative flex gap-4 overflow-hidden rounded-2xl av-glass p-5';
  const panelIcon = 'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-900/50 dark:text-brand-200';
  const eyebrow = 'text-[0.6875rem] font-semibold uppercase tracking-[0.08em] text-slate-500 dark:text-slate-400';

  return (
    <div className="relative isolate space-y-6">
      <Crystals />
      <div>
        <h1 className="text-3xl">Welcome, {m.first_name}</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          {fullName(m)} · Member No. <span data-testid="member-number" className="font-medium text-slate-700 dark:text-slate-200">{m.member_number}</span> · As of {formatDate(data.today)}
        </p>
      </div>

      <div className="space-y-4" data-testid="member-cards">
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
          <HeroBalance
            label="Total Contributed"
            value={formatPeso(c.total_contributed)}
            hint={`${m.number_of_heads} head(s) · ${formatPeso(contribution.headValue)} per Head`}
            metrics={[
              { label: 'Contributed This Month', value: formatPeso(c.contributed_this_month) },
              { label: 'Expected per Cutoff', value: formatPeso(contribution.perCutoff), hint: `${formatPeso(contribution.monthly)} per month` },
              { label: 'Number of Heads', value: m.number_of_heads },
            ]}
          />
          <QuickActions items={actions} />
        </div>

        {data.cycleProgress && (
          <CycleProgress progress={data.cycleProgress} today={data.today} className="rounded-2xl av-glass p-5" />
        )}

        <div className="grid gap-4 md:grid-cols-2">
          <div className={panel} data-testid="next-cutoff">
            <span className={panelIcon} aria-hidden="true"><CalendarClock className="h-5 w-5" strokeWidth={1.8} /></span>
            <div>
              <p className={eyebrow}>Next contribution</p>
              <p className="mt-1 font-semibold text-slate-900 dark:text-white">
                {formatDate(nextCutoff.date)} ({CUTOFF_LABELS[nextCutoff.cutoff_number]}) · <span className="tabular">{formatPeso(nextCutoff.expected)}</span>
              </p>
              {nextCutoff.cutoffs_due > 1 && (
                <p className="mt-0.5 text-xs font-medium text-gold-700 dark:text-gold-300" data-testid="december-cutoffs">
                  {nextCutoff.cutoffs_due} cutoffs due that day: this one and the matching December cutoff.
                </p>
              )}
              <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
                {nextCutoff.status === 'paid' ? 'Already fully paid. Thank you!'
                  : Number(nextCutoff.paid) > 0 ? `Paid ${formatPeso(nextCutoff.paid)} so far, ${formatPeso(remaining)} to go.`
                    : 'Not paid yet.'}
              </p>
            </div>
          </div>
          <div className={panel} data-testid="next-installment">
            <span className={panelIcon} aria-hidden="true"><HandCoins className="h-5 w-5" strokeWidth={1.8} /></span>
            <div>
              <p className={eyebrow}>Next loan instalment</p>
              {nextInstallment ? (
                <>
                  <p className="mt-1 font-semibold text-slate-900 dark:text-white">
                    {formatDate(nextInstallment.due_date)} · <span className="tabular">{formatPeso(nextInstallment.amount)}</span> due
                  </p>
                  <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
                    <Link to={`/my/loans/${nextInstallment.loan_id}`} className="font-medium text-brand-600 underline-offset-4 hover:underline dark:text-brand-300">
                      {nextInstallment.loan_reference}
                    </Link>{' '}
                    · instalment {nextInstallment.installment_number}{' '}
                    {nextInstallment.due_date < data.today && <StatusBadge status="overdue" />}
                  </p>
                </>
              ) : (
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">No loan payments due.</p>
              )}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5">
          <SummaryCard label="Outstanding Loan Balance" value={formatPeso(c.outstanding_balance)} icon={Wallet} to="/my/loans"
            hint={c.overdue_loans ? `${c.overdue_loans} overdue loan(s)` : `${c.active_loans} active loan(s)`}
            tone={c.overdue_loans ? 'text-red-700 dark:text-red-300' : ''} accent={c.overdue_loans ? 'red' : 'gold'} />
          <SummaryCard label="Total Loan Received" value={formatPeso(c.total_loan_received)} icon={Landmark} />
          <SummaryCard label="Total Loan Paid" value={formatPeso(c.total_loan_paid)} icon={PiggyBank} />
          <SummaryCard label="Missed Cutoffs" value={c.missed_cutoffs} icon={CircleSlash} to="/my/contributions"
            tone={c.missed_cutoffs ? 'text-red-700 dark:text-red-300' : ''} accent={c.missed_cutoffs ? 'red' : 'gold'} />
          <SummaryCard label="Partial Cutoffs" value={c.partial_cutoffs} icon={CircleDashed} to="/my/contributions"
            tone={c.partial_cutoffs ? 'text-gold-700 dark:text-gold-300' : ''} accent={c.partial_cutoffs ? 'amber' : 'gold'} />
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="min-w-0 lg:col-span-2">
          <ChartCard
            title="My contributions per month"
            subtitle="Expected (by cutoff month) vs paid (by payment date), last 12 months"
            legend={monthlySeries.map((s) => ({ label: s.name, color: s.color }))}
            table={<DataTable rows={charts.monthly} columns={[
              { key: 'month', label: 'Month', format: monthLabel },
              pesoCol('expected', 'Expected'), pesoCol('paid', 'Paid'),
            ]} />}
          >
            <TrendChart kind="bar" data={charts.monthly} xKey="month" xFormatter={shortMonth} tooltipLabel={monthLabel} series={monthlySeries} />
          </ChartCard>
        </div>
        <ChartCard title="My contribution status" subtitle="Cutoffs in the last 12 months"
          empty={charts.contributionStatus.length ? null : 'No cutoffs yet.'}>
          <StatusBars rows={charts.contributionStatus} order={['paid', 'partial', 'pending', 'no_contribution']} />
        </ChartCard>
      </div>

      <ChartCard
        title="My loan balance"
        subtitle="Balance at the end of each month (this month: today)"
        empty={hasLoans ? null : 'You have no released loans.'}
        table={<DataTable rows={charts.loanBalance} columns={[
          { key: 'month', label: 'Month', format: monthLabel }, pesoCol('balance', 'Balance'),
        ]} />}
      >
        <TrendChart data={charts.loanBalance} xKey="month" xFormatter={shortMonth} tooltipLabel={monthLabel}
          series={[{ key: 'balance', name: 'Balance', color: SERIES[0] }]} height={200} />
      </ChartCard>
    </div>
  );
}
