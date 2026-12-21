import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, Wallet } from 'lucide-react';
import { listContributions, listPeriods } from '../../services/contributionApi';
import { getErrorMessage } from '../../utils/errors';
import { formatPeso, formatDate, fullName, periodLabel, todayManila } from '../../utils/format';
import { inputClass } from '../../utils/styles';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import Pagination from '../../components/common/Pagination.jsx';
import RecordPaymentModal from '../../components/contributions/RecordPaymentModal.jsx';
import { SkeletonLines } from '../../components/common/Skeleton.jsx';

const PAGE_SIZE = 10;
const STATUS_CHIPS = [
  ['paid', 'Paid'],
  ['partial', 'Partial'],
  ['pending', 'Pending'],
  ['no_contribution', 'No Contribution'],
];

function Card({ label, value, note }) {
  return (
    <div className="rounded-2xl av-glass p-4">
      <p className="text-xs uppercase text-slate-500 dark:text-slate-400">{label}</p>
      <p className="mt-1 text-xl font-bold">{value}</p>
      {note && <p className="text-xs text-slate-500 dark:text-slate-400">{note}</p>}
    </div>
  );
}

export default function ContributionMonitoringPage() {
  const [periods, setPeriods] = useState([]);
  const [periodsLoaded, setPeriodsLoaded] = useState(false);
  const [periodId, setPeriodId] = useState('');
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [payFor, setPayFor] = useState(null);
  const [notice, setNotice] = useState('');

  // Cutoff periods for the dropdown. The newest one that is open is selected first; December's
  // cutoffs can open early (Phase 16), so the month's own cutoff goes before them.
  useEffect(() => {
    listPeriods()
      .then((list) => {
        setPeriods(list);
        const today = todayManila();
        const current = list.filter((p) => p.opens_on <= today)
          .sort((a, b) => b.due_date.localeCompare(a.due_date) || a.cutoff_date.localeCompare(b.cutoff_date))[0] || list[0];
        if (current) setPeriodId(String(current.id));
      })
      .catch((err) => setError(getErrorMessage(err)))
      .finally(() => setPeriodsLoaded(true));
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      setQ(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    if (!periodsLoaded) return undefined;
    let cancelled = false;
    setLoading(true);
    listContributions({
      period_id: periodId || undefined,
      status: status || undefined,
      q: q || undefined,
      page,
      limit: PAGE_SIZE,
    })
      .then((result) => {
        if (cancelled) return;
        setData(result);
        setError('');
      })
      .catch((err) => !cancelled && setError(getErrorMessage(err)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [periodsLoaded, periodId, status, q, page, reloadKey]);

  const rows = data?.contributions || [];
  const summary = data?.summary;
  const pagination = data?.pagination;
  const outstanding = summary ? Number(summary.total_expected) - Number(summary.total_actual) : 0;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-3xl">Contribution Monitoring</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Cutoff records are created automatically for every active member. Record payments here as they are received.
        </p>
      </div>

      {notice && (
        <div className="flex items-start justify-between gap-3 av-toast rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-900/30 dark:text-emerald-200">
          <span>{notice}</span>
          <button onClick={() => setNotice('')} aria-label="Dismiss" className="font-bold">×</button>
        </div>
      )}

      <div className="flex flex-col gap-3 rounded-2xl av-glass p-4 lg:flex-row">
        <select className={`${inputClass} lg:w-64`} value={periodId} aria-label="Cutoff"
          onChange={(e) => { setPeriodId(e.target.value); setPage(1); }}>
          <option value="">All cutoffs</option>
          {periods.map((p) => (
            <option key={p.id} value={p.id}>{periodLabel(p)}</option>
          ))}
        </select>
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input className={`${inputClass} pl-9`} placeholder="Search by name or member number"
            value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search members" />
        </div>
        <select className={`${inputClass} lg:w-48`} value={status} aria-label="Filter by status"
          onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
          <option value="">All statuses</option>
          {STATUS_CHIPS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </div>

      {summary && (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Card label="Expected" value={formatPeso(summary.total_expected)} note={`${summary.total} records`} />
            <Card label="Collected" value={formatPeso(summary.total_actual)} />
            <Card label="Outstanding" value={formatPeso(outstanding)} />
          </div>
          <div className="flex flex-wrap gap-2">
            {STATUS_CHIPS.map(([value, label]) => (
              <button key={value} onClick={() => { setStatus(status === value ? '' : value); setPage(1); }}
                className={`min-h-9 rounded-full border px-3.5 py-1 text-sm transition ${status === value ? 'border-brand-800 bg-brand-800 font-semibold text-white dark:border-brand-500 dark:bg-brand-600' : 'border-slate-300 bg-white text-slate-700 hover:border-brand-300 hover:bg-brand-50 dark:border-slate-600 dark:bg-transparent dark:text-slate-200 dark:hover:bg-slate-700'}`}>
                {label}: {summary[value]}
              </button>
            ))}
          </div>
        </>
      )}

      <div className="overflow-hidden rounded-2xl av-glass">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500 dark:border-slate-700 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3">Member</th>
                <th className="px-4 py-3">Heads</th>
                {!periodId && <th className="px-4 py-3">Cutoff</th>}
                <th className="px-4 py-3">Expected</th>
                <th className="px-4 py-3">Paid</th>
                <th className="px-4 py-3">Balance</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Last payment</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {loading && rows.length === 0 ? (
                <tr><td colSpan={9} className="p-6 text-center"><SkeletonLines /></td></tr>
              ) : error ? (
                <tr><td colSpan={9} className="p-6 text-center text-red-600">{error}</td></tr>
              ) : rows.length === 0 ? (
                <tr><td colSpan={9} className="p-6 text-center text-slate-500 dark:text-slate-400">No contribution records found.</td></tr>
              ) : (
                rows.map((c) => (
                  <tr key={c.id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-700/40">
                    <td className="px-4 py-3">
                      <Link to={`/contributions/${c.id}`} className="font-medium text-brand-600 underline-offset-4 hover:underline dark:text-brand-300">
                        {fullName(c)}
                      </Link>
                      <p className="font-mono text-xs text-slate-500 dark:text-slate-400">{c.member_number}</p>
                    </td>
                    <td className="px-4 py-3">{c.number_of_heads_snapshot}</td>
                    {!periodId && <td className="px-4 py-3">{periodLabel(c)}</td>}
                    <td className="px-4 py-3">{formatPeso(c.expected_amount)}</td>
                    <td className="px-4 py-3">{formatPeso(c.actual_amount)}</td>
                    <td className="px-4 py-3">{formatPeso(c.balance)}</td>
                    <td className="px-4 py-3">
                      <StatusBadge status={c.status} />
                      {c.paid_late && <span className="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-700 dark:bg-amber-900/30 dark:text-amber-300">Late</span>}
                    </td>
                    <td className="px-4 py-3">{formatDate(c.last_payment_date)}</td>
                    <td className="px-4 py-3 text-right">
                      {Number(c.balance) > 0 && (
                        <button onClick={() => setPayFor(c)}
                          className="inline-flex items-center gap-1 rounded-lg bg-brand-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-900">
                          <Wallet className="h-3.5 w-3.5" /> Record payment
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {pagination && (
          <Pagination page={pagination.page} totalPages={pagination.totalPages}
            total={pagination.total} limit={pagination.limit} onPageChange={setPage} />
        )}
      </div>

      {payFor && (
        <RecordPaymentModal
          contribution={payFor}
          onClose={() => setPayFor(null)}
          onSaved={(detail) => {
            setPayFor(null);
            setNotice(`Payment recorded for ${fullName(detail.contribution)}. Status: ${detail.contribution.status.replace('_', ' ')}.`);
            setReloadKey((k) => k + 1);
          }}
        />
      )}
    </div>
  );
}
