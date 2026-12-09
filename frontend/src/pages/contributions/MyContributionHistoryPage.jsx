import { useEffect, useState } from 'react';

import { listMyPayments } from '../../services/contributionApi';
import { getErrorMessage } from '../../utils/errors';
import { formatPeso, formatDate, periodLabel, METHOD_LABELS } from '../../utils/format';
import { inputClass } from '../../utils/styles';
import Pagination from '../../components/common/Pagination.jsx';
import { SkeletonLines } from '../../components/common/Skeleton.jsx';
import ReceiptButton from '../../components/documents/ReceiptButton.jsx';

const PAGE_SIZE = 12;
const THIS_YEAR = new Date().getFullYear();
const YEARS = Array.from({ length: 5 }, (_, i) => THIS_YEAR - i);

export default function MyContributionHistoryPage() {
  const [year, setYear] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    listMyPayments({ year: year || undefined, page, limit: PAGE_SIZE })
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
  }, [year, page]);

  const payments = data?.payments || [];
  const pagination = data?.pagination;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-3xl">My Contribution History</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">Every payment you made, with the date it was received.</p>
      </div>

      <div className="flex flex-col gap-3 rounded-2xl bg-white p-4 shadow dark:bg-slate-800 sm:flex-row sm:items-center sm:justify-between">
        <select className={`${inputClass} sm:w-40`} value={year} aria-label="Year"
          onChange={(e) => { setYear(e.target.value); setPage(1); }}>
          <option value="">All years</option>
          {YEARS.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
        {data && (
          <p className="text-sm">
            Total paid: <span className="text-lg font-bold">{formatPeso(data.totalCollected)}</span>
          </p>
        )}
      </div>

      <div className="overflow-hidden rounded-2xl bg-white shadow dark:bg-slate-800">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500 dark:border-slate-700 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3">Paid on</th>
                <th className="px-4 py-3">For cutoff</th>
                <th className="px-4 py-3">Amount</th>
                <th className="px-4 py-3">Method</th>
                <th className="px-4 py-3">Reference</th>
                <th className="px-4 py-3">Receipt</th>
              </tr>
            </thead>
            <tbody>
              {loading && payments.length === 0 ? (
                <tr><td colSpan={6} className="p-6 text-center"><SkeletonLines /></td></tr>
              ) : error ? (
                <tr><td colSpan={6} className="p-6 text-center text-red-600">{error}</td></tr>
              ) : payments.length === 0 ? (
                <tr><td colSpan={6} className="p-6 text-center text-slate-500 dark:text-slate-400">No payments yet.</td></tr>
              ) : (
                payments.map((p) => (
                  <tr key={p.id} className="border-b border-slate-100 last:border-0 dark:border-slate-700">
                    <td className="px-4 py-3">
                      {formatDate(p.payment_date)}
                      {p.is_late && <span className="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-700 dark:bg-amber-900/30 dark:text-amber-300">Late</span>}
                    </td>
                    <td className="px-4 py-3">{periodLabel(p)}</td>
                    <td className="px-4 py-3 font-semibold">{formatPeso(p.amount)}</td>
                    <td className="px-4 py-3">{METHOD_LABELS[p.payment_method] || p.payment_method}</td>
                    <td className="px-4 py-3">{p.reference_number || '—'}</td>
                    <td className="px-4 py-3"><ReceiptButton kind="contribution" payment={p} mine /></td>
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
