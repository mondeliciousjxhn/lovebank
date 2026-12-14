import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  RefreshCw, Users, UserPlus, ClipboardList, FilePlus2, Inbox, FileBarChart, Coins, Wallet, HandCoins, AlertTriangle,
  CircleSlash, CircleDashed, CalendarClock, Receipt, UserRound, RotateCcw, PiggyBank, Landmark, BadgeCheck,
} from 'lucide-react';
import { getStaffDashboard } from '../../services/dashboardApi';
import { getErrorMessage } from '../../utils/errors';
import { formatPeso, formatDate, formatDateTime, fullName, MONTHS } from '../../utils/format';
import { secondaryButton, cardClass } from '../../utils/styles';
import useAuth from '../../hooks/useAuth';
import { PageSkeleton } from '../../components/common/Skeleton.jsx';
import HeroBalance from '../../components/dashboard/HeroBalance.jsx';
import QuickActions from '../../components/dashboard/QuickActions.jsx';
import ActivityList from '../../components/dashboard/ActivityList.jsx';
import SummaryCard from '../../components/common/SummaryCard.jsx';
import ChartCard, { DataTable } from '../../components/charts/ChartCard.jsx';
import TrendChart from '../../components/charts/TrendChart.jsx';
import StatusBars from '../../components/charts/StatusBars.jsx';
import { monthLabel, shortMonth, SERIES } from '../../components/charts/chartUtils';
import CycleFigures from '../../components/cycles/CycleFigures.jsx';
import Crystals from '../../components/dashboard/Crystals.jsx';

const CONTRIB_ORDER = ['paid', 'partial', 'pending', 'no_contribution'];
const LOAN_ORDER = ['pending', 'approved', 'released', 'partially_paid', 'overdue', 'fully_paid', 'cancelled'];
const CORRECTION_LABELS = {
  contribution_payment: 'Contribution payment voided',
  loan_payment: 'Loan payment voided',
  loan_adjustment: 'Loan adjustment voided',
  loan_cancelled: 'Loan cancelled',
  cash_entry: 'Cash entry voided',
};
const correctionLink = (c) =>
  c.kind === 'contribution_payment' ? `/contributions/${c.link_id}`
    : c.kind === 'cash_entry' ? '/cash' : `/loans/${c.link_id}`;

const cutoffLabel = (p) => formatDate(p.cutoff_date);
const pesoCol = (key, label) => ({ key, label, right: true, format: formatPeso });

export default function StaffDashboard() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const load = () => {
    setLoading(true);
    getStaffDashboard()
      .then((d) => { setData(d); setError(''); })
      .catch((err) => setError(getErrorMessage(err)))
      .finally(() => setLoading(false));
  };
  useEffect(load, []);

  if (error && !data) return <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-900/25 dark:text-red-200">{error}</p>;
  if (!data) return <PageSkeleton />;

  const { cards: c, charts, recent } = data;
  const thisMonth = `${MONTHS[Number(data.today.slice(5, 7)) - 1]} ${data.today.slice(0, 4)}`;
  const trendSeries = [
    { key: 'contributions', name: 'Contributions', color: SERIES[0] },
    { key: 'loan_releases', name: 'Loan releases', color: SERIES[1] },
    { key: 'loan_repayments', name: 'Loan repayments', color: SERIES[2] },
  ];
  const perfSeries = [
    { key: 'expected', name: 'Expected', color: SERIES[0] },
    { key: 'actual', name: 'Collected', color: SERIES[1] },
  ];
  const monthlyEmpty = charts.monthly.every((r) => Number(r.contributions) + Number(r.loan_releases) + Number(r.loan_repayments) === 0);

  const actions = [
    { to: '/contributions', label: 'Record contributions', description: 'Monitor cutoffs and take payments', icon: ClipboardList },
    { to: '/loans/new', label: 'Register a loan', description: 'Quote, register and release', icon: FilePlus2 },
    { to: '/loans/applications', label: 'Review applications', description: 'Members waiting for a decision', icon: Inbox, badge: c.applications_waiting },
    ...(c.loan_approval_required
      ? [{ to: '/loans/approvals', label: 'Approve loans', description: 'Loans waiting before release', icon: BadgeCheck, badge: c.loans_awaiting_approval }]
      : []),
    { to: '/members/new', label: 'Register a member', description: 'Add a member and their login', icon: UserPlus },
    { to: '/reports', label: 'Reports', description: 'Summaries, PDF and Excel', icon: FileBarChart },
    user.role === 'admin'
      ? { to: '/cash', label: 'Cash ledger', description: 'Manual cash in and out', icon: Coins }
      : { to: '/loans/payments', label: 'Loan payments', description: 'Repayments received', icon: HandCoins },
  ];

  return (
    <div className="relative isolate space-y-6">
      <Crystals />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl">Welcome back, {user.username}</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Here&apos;s your overview as of {formatDate(data.today)} (Philippine time)</p>
        </div>
        <button type="button" className={secondaryButton} onClick={load} disabled={loading}>
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      <CycleFigures cycle={data.cycle} />

      <div className="space-y-4" data-testid="staff-cards">
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
          <HeroBalance
            label="Cash Balance"
            value={formatPeso(c.cash_balance)}
            hint="Money on hand (cash ledger)"
            metrics={[
              { label: 'Contributions This Month', value: formatPeso(c.contributions_this_month), hint: thisMonth },
              { label: 'Loans Released This Month', value: formatPeso(c.loans_released_this_month), hint: thisMonth },
              { label: 'Loan Repayments Collected', value: formatPeso(c.repayments_collected), hint: 'All time' },
            ]}
          />
          <QuickActions items={actions} />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <SummaryCard label="Contributions Collected" value={formatPeso(c.contributions_collected)} hint="All time, valid payments" icon={PiggyBank} />
          <SummaryCard label="Loans Released" value={formatPeso(c.loans_released)} hint="Principal, all time" icon={Landmark} />
          <SummaryCard label="Outstanding Loans" value={formatPeso(c.outstanding_loans)} hint={`${c.active_loans} active loan(s)`} icon={Wallet} />
          <SummaryCard label="Active Members" value={c.active_members} icon={Users} to="/members" />
        </div>

        <div>
          <h2 className="mb-3 text-[0.7rem] font-semibold uppercase tracking-[0.18em] text-slate-500 dark:text-slate-400">Needs attention</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <SummaryCard label="No Contribution" value={c.no_contribution_total} icon={CircleSlash} to="/contributions"
              hint={`${c.no_contribution_this_month} for ${thisMonth} cutoffs`} tone={c.no_contribution_total ? 'text-red-700 dark:text-red-300' : ''} accent={c.no_contribution_total ? 'red' : 'gold'} />
            <SummaryCard label="Partial Contributions" value={c.partial_total} icon={CircleDashed} to="/contributions"
              hint={`${c.partial_this_month} for ${thisMonth} cutoffs`} tone={c.partial_total ? 'text-gold-700 dark:text-gold-300' : ''} accent={c.partial_total ? 'amber' : 'gold'} />
            <SummaryCard label="Overdue Loans" value={c.overdue_loans} icon={AlertTriangle} to="/loans"
              tone={c.overdue_loans ? 'text-red-700 dark:text-red-300' : ''} accent={c.overdue_loans ? 'red' : 'gold'} />
            <SummaryCard label="Applications Waiting" value={c.applications_waiting} icon={CalendarClock}
              hint={c.applications_waiting ? <Link to="/loans/applications" className="font-medium text-brand-600 underline-offset-4 hover:underline dark:text-brand-300">Review now</Link> : 'None'} />
          </div>
        </div>
      </div>

      <ChartCard
        title="Money in and out per month"
        subtitle="Last 12 months, by payment or release date"
        legend={trendSeries.map((s) => ({ label: s.name, color: s.color }))}
        empty={monthlyEmpty ? 'No payments or releases in the last 12 months yet.' : null}
        table={<DataTable rows={charts.monthly} columns={[
          { key: 'month', label: 'Month', format: monthLabel },
          pesoCol('contributions', 'Contributions'), pesoCol('loan_releases', 'Loan releases'), pesoCol('loan_repayments', 'Repayments'),
        ]} />}
      >
        <TrendChart kind="bar" data={charts.monthly} xKey="month" xFormatter={shortMonth} tooltipLabel={monthLabel} series={trendSeries} />
      </ChartCard>

      <ChartCard
        title="Cash on hand"
        subtitle="At the end of each month, last 12 months"
        table={<DataTable rows={charts.monthly} columns={[
          { key: 'month', label: 'Month', format: monthLabel }, pesoCol('cash_on_hand', 'Cash on hand'),
        ]} />}
      >
        <TrendChart kind="line" data={charts.monthly} xKey="month" xFormatter={shortMonth} tooltipLabel={monthLabel}
          series={[{ key: 'cash_on_hand', name: 'Cash on hand', color: SERIES[0] }]} />
      </ChartCard>

      <section className={`${cardClass} min-w-0`} aria-label="Members who are behind" data-testid="members-behind">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="font-semibold text-slate-900 dark:text-white">Members who are behind</h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Cutoffs past their due date that are not fully paid, and overdue loans. Most owed first.
            </p>
          </div>
          {data.behind.total > data.behind.rows.length && (
            <p className="text-xs text-slate-500 dark:text-slate-400">Showing {data.behind.rows.length} of {data.behind.total}</p>
          )}
        </div>
        {data.behind.rows.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-200 py-6 text-center text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
            Nobody is behind. Everyone is up to date.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm" data-no-stack>
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500 dark:border-slate-700 dark:text-slate-400">
                  <th className="py-1.5 pr-3">Member</th>
                  <th className="py-1.5 pr-3 text-right">Missed cutoffs</th>
                  <th className="py-1.5 pr-3 text-right">Contributions owed</th>
                  <th className="py-1.5 pr-3 text-right">Overdue loans</th>
                  <th className="py-1.5 pr-3 text-right">Overdue loan balance</th>
                </tr>
              </thead>
              <tbody>
                {data.behind.rows.map((r) => (
                  <tr key={r.member_id} className="border-b border-slate-100 dark:border-slate-700/60">
                    <td className="py-1.5 pr-3">
                      <Link to={`/members/${r.member_id}`} className="font-medium text-brand-600 underline-offset-4 hover:underline dark:text-brand-300">
                        {fullName(r)}
                      </Link>{' '}
                      <span className="font-mono text-xs text-slate-500">{r.member_number}</span>
                    </td>
                    <td className="py-1.5 pr-3 text-right tabular-nums">{r.missed_cutoffs}</td>
                    <td className="py-1.5 pr-3 text-right tabular-nums">{formatPeso(r.contribution_owed)}</td>
                    <td className="py-1.5 pr-3 text-right tabular-nums">{r.overdue_loans}</td>
                    <td className="py-1.5 pr-3 text-right tabular-nums">{formatPeso(r.loan_overdue_balance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="min-w-0 lg:col-span-2">
          <ChartCard
            title="Expected vs collected per cutoff"
            subtitle="Latest 12 cutoffs"
            legend={perfSeries.map((s) => ({ label: s.name, color: s.color }))}
            empty={charts.collectionPerformance.length ? null : 'No contribution cutoffs yet.'}
            table={<DataTable rows={charts.collectionPerformance} columns={[
              { key: 'cutoff_date', label: 'Cutoff', format: (v) => formatDate(v) },
              pesoCol('expected', 'Expected'), pesoCol('actual', 'Collected'),
              { key: 'rate', label: 'Collected %', right: true, format: (_, r) => (Number(r.expected) ? `${Math.round((Number(r.actual) / Number(r.expected)) * 100)}%` : '—') },
            ]} />}
          >
            <TrendChart kind="bar" data={charts.collectionPerformance} xKey="cutoff_date"
              xFormatter={(d) => `${shortMonth(d.slice(0, 7))} ${Number(d.slice(8, 10))}`} tooltipLabel={cutoffLabel}
              series={perfSeries} />
          </ChartCard>
        </div>
        <div className="space-y-6">
          <ChartCard title="Contribution status" subtitle="Cutoffs in the last 12 months"
            empty={charts.contributionStatus.length ? null : 'No contributions yet.'}>
            <StatusBars rows={charts.contributionStatus} order={CONTRIB_ORDER} />
          </ChartCard>
          <ChartCard title="Loan status" subtitle="All loans" empty={charts.loanStatus.length ? null : 'No loans yet.'}>
            <StatusBars rows={charts.loanStatus} order={LOAN_ORDER} />
          </ChartCard>
        </div>
      </div>

      <h2 className="pt-2 text-[0.7rem] font-semibold uppercase tracking-[0.18em] text-slate-500 dark:text-slate-400">Recent activity</h2>
      <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
        <ActivityList title="Latest contributions" icon={Receipt} items={recent.contributions} empty="No payments yet."
          render={(p) => ({
            to: `/contributions/${p.contribution_id}`,
            main: `${fullName(p)} (${p.member_number})`,
            sub: `Cutoff ${formatDate(p.cutoff_date)} · paid ${formatDate(p.payment_date)}`,
            amount: p.amount,
          })} />
        <ActivityList title="Latest loan releases" icon={Wallet} items={recent.loanReleases} empty="No releases yet."
          render={(l) => ({
            to: `/loans/${l.id}`,
            main: `${l.loan_reference} · ${fullName(l)}`,
            sub: `Released ${formatDate(l.release_date)}`,
            amount: l.principal_amount,
          })} />
        <ActivityList title="Latest loan repayments" icon={HandCoins} items={recent.loanRepayments} empty="No repayments yet."
          render={(p) => ({
            to: `/loans/${p.loan_id}`,
            main: `${p.loan_reference} · ${fullName(p)}`,
            sub: `Paid ${formatDate(p.payment_date)}`,
            amount: p.amount,
          })} />
        <ActivityList title="New members" icon={UserRound} items={recent.newMembers} empty="No members yet."
          render={(m) => ({
            to: `/members/${m.id}`,
            main: `${fullName(m)} (${m.member_number})`,
            sub: `Registered ${formatDate(m.date_registered)}`,
          })} />
        <div className="min-w-0 md:col-span-2">
          <ActivityList title="Recent voids and cancellations" icon={RotateCcw} items={recent.corrections} empty="Nothing voided or cancelled."
            render={(x) => ({
              to: correctionLink(x),
              main: `${CORRECTION_LABELS[x.kind]}${x.loan_reference ? ` · ${x.loan_reference}` : ''}${x.member_number ? ` · ${fullName(x)}` : ''}`,
              sub: `${formatDateTime(x.at)} by ${x.by_username || '—'} — "${x.reason}"`,
              amount: x.amount,
            })} />
        </div>
      </div>
    </div>
  );
}

