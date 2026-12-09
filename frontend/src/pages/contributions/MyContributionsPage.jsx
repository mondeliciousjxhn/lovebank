import { useEffect, useState } from 'react';

import { listMyContributions } from '../../services/contributionApi';
import { getErrorMessage } from '../../utils/errors';
import { formatPeso, formatDate, periodLabel } from '../../utils/format';
import { inputClass } from '../../utils/styles';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import Pagination from '../../components/common/Pagination.jsx';
import { SkeletonLines } from '../../components/common/Skeleton.jsx';

const PAGE_SIZE = 12;
const THIS_YEAR = new Date().getFullYear();
const YEARS = Array.from({ length: 5 }, (_, i) => THIS_YEAR - i);

function Card({ label, value, tone }) {
  return (
    <div className="rounded-2xl bg-white p-4 shadow dark:bg-slate-800">
      <p className="text-xs uppercase text-slate-500 dark:text-slate-400">{label}</p>
      <p className={`mt-1 text-xl font-bold ${tone || ''}`}>{value}</p>
    </div>
  );
}

export default function MyContributionsPage() {
  const [year, setYear] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    listMyContributions({ year: year || undefined, status: status || undefined, page, limit: PAGE_SIZE })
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
  }, [year, status, page]);

  const rows = data?.contributions || [];
  const summary = data?.summary;
  const pagination = data?.pagination;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-3xl">My Contribution Monitoring</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">Your contribution status for every cutoff (the 15th and the end of each month).</p>
      </div>

      <div className="flex flex-col gap-3 rounded-2xl bg-white p-4 shadow dark:bg-slate-800 sm:flex-row">
        <select className={`${inputClass} sm:w-40`} value={year} aria-label="Year"
          onChange={(e) => { setYear(e.target.value); setPage(1); }}>
          <option value="">All years</option>
          {YEARS.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
        <select className={`${inputClass} sm:w-52`} value={status} aria-label="Status"
          onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
          <option value="">All statuses</option>
          <option value="paid">Paid</option>
          <option value="partial">Partial</option>
          <option value="pending">Pending</option>
          <option value="no_contribution">No Contribution</option>
        </select>
      </div>

      {summary && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Card label="Expected" value={formatPeso(summary.total_expected)} />
          <Card label="Paid" value={formatPeso(summary.total_actual)} />
          <Card label="Missed cutoffs" value={summary.no_contribution} tone={summary.no_contribution ? 'text-red-600' : ''} />
          <Card label="Partial cutoffs" value={summary.partial} tone={summary.partial ? 'text-amber-600' : ''} />
        </div>
      )}

      <div className="overflow-hidden rounded-2xl bg-white shadow dark:bg-slate-800">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500 dark:border-slate-700 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3">Cutoff</th>
                <th className="px-4 py-3">Heads</th>
                <th className="px-4 py-3">Expected</th>
                <th className="px-4 py-3">Paid</th>
                <th className="px-4 py-3">Balance</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Last payment</th>
              </tr>
            </thead>
            <tbody>
              {loading && rows.length === 0 ? (
                <tr><td colSpan={7} className="p-6 text-center"><SkeletonLines /></td></tr>
              ) : error ? (
                <tr><td colSpan={7} className="p-6 text-center text-red-600">{error}</td></tr>
              ) : rows.length === 0 ? (
                <tr><td colSpan={7} className="p-6 text-center text-slate-500 dark:text-slate-400">No contribution records yet.</td></tr>
              ) : (
                rows.map((c) => (
                  <tr key={c.id} className="border-b border-slate-100 last:border-0 dark:border-slate-700">
                    <td className="px-4 py-3">{periodLabel(c)}</td>
                    <td className="px-4 py-3">{c.number_of_heads_snapshot}</td>
                    <td className="px-4 py-3">{formatPeso(c.expected_amount)}</td>
                    <td className="px-4 py-3">{formatPeso(c.actual_amount)}</td>
                    <td className="px-4 py-3">{formatPeso(c.balance)}</td>
                    <td className="px-4 py-3">
                      <StatusBadge status={c.status} />
                      {c.paid_late && <span className="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-700 dark:bg-amber-900/30 dark:text-amber-300">Paid late</span>}
                    </td>
                    <td className="px-4 py-3">{formatDate(c.last_payment_date)}</td>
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
    </div>
  );
}
