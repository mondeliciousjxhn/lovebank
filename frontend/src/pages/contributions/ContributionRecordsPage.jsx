import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search } from 'lucide-react';
import { listPayments, listPeriods } from '../../services/contributionApi';
import { getErrorMessage } from '../../utils/errors';
import { formatPeso, formatDate, fullName, periodLabel, MONTHS, METHOD_LABELS } from '../../utils/format';
import { inputClass } from '../../utils/styles';
import Pagination from '../../components/common/Pagination.jsx';
import { SkeletonLines } from '../../components/common/Skeleton.jsx';
import ReceiptButton from '../../components/documents/ReceiptButton.jsx';

const PAGE_SIZE = 15;

export default function ContributionRecordsPage() {
  const [years, setYears] = useState([]);
  const [filters, setFilters] = useState({ year: '', month: '', cutoff: '', from: '', to: '', includeVoid: false });
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    listPeriods()
      .then((list) => setYears([...new Set(list.map((p) => p.year))].sort((a, b) => b - a)))
      .catch(() => setYears([]));
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      setQ(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    listPayments({
      q: q || undefined,
      year: filters.year || undefined,
      month: filters.month || undefined,
      cutoff: filters.cutoff || undefined,
      from: filters.from || undefined,
      to: filters.to || undefined,
      include_void: filters.includeVoid ? 'true' : undefined,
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
  }, [q, filters, page]);

  const setFilter = (name) => (event) => {
    const value = event.target.type === 'checkbox' ? event.target.checked : event.target.value;
    setFilters((f) => ({ ...f, [name]: value }));
    setPage(1);
  };

  const payments = data?.payments || [];
  const pagination = data?.pagination;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-3xl">Contribution Records</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">Every payment received, with the date it was actually paid.</p>
      </div>

      <div className="grid gap-3 rounded-2xl bg-white p-4 shadow dark:bg-slate-800 sm:grid-cols-2 xl:grid-cols-6">
        <div className="relative sm:col-span-2 xl:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input className={`${inputClass} pl-9`} placeholder="Search by name or member number"
            value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search members" />
        </div>
        <select className={inputClass} value={filters.year} onChange={setFilter('year')} aria-label="Year">
          <option value="">All years</option>
          {years.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
        <select className={inputClass} value={filters.month} onChange={setFilter('month')} aria-label="Month">
          <option value="">All months</option>
          {MONTHS.map((name, i) => <option key={name} value={i + 1}>{name}</option>)}
        </select>
        <select className={inputClass} value={filters.cutoff} onChange={setFilter('cutoff')} aria-label="Cutoff">
          <option value="">Both cutoffs</option>
          <option value="1">15th</option>
          <option value="2">End of month</option>
        </select>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={filters.includeVoid} onChange={setFilter('includeVoid')} />
          Show voided
        </label>
        <div>
          <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400" htmlFor="f-from">Paid from</label>
          <input id="f-from" type="date" className={inputClass} value={filters.from} onChange={setFilter('from')} />
        </div>
        <div>
          <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400" htmlFor="f-to">Paid until</label>
          <input id="f-to" type="date" className={inputClass} value={filters.to} onChange={setFilter('to')} />
        </div>
      </div>

      {data && (
        <div className="rounded-2xl bg-white p-4 shadow dark:bg-slate-800">
          <p className="text-xs uppercase text-slate-500 dark:text-slate-400">Total collected (matching filters, voided excluded)</p>
          <p className="mt-1 text-xl font-bold">{formatPeso(data.totalCollected)}</p>
        </div>
      )}

      <div className="overflow-hidden rounded-2xl bg-white shadow dark:bg-slate-800">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500 dark:border-slate-700 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3">Paid on</th>
                <th className="px-4 py-3">Member</th>
                <th className="px-4 py-3">Cutoff</th>
                <th className="px-4 py-3">Heads</th>
                <th className="px-4 py-3">Expected</th>
                <th className="px-4 py-3">Amount</th>
                <th className="px-4 py-3">Method</th>
                <th className="px-4 py-3">Reference</th>
                <th className="px-4 py-3">Receipt</th>
                <th className="px-4 py-3">Recorded by</th>
              </tr>
            </thead>
            <tbody>
              {loading && payments.length === 0 ? (
                <tr><td colSpan={10} className="p-6 text-center"><SkeletonLines /></td></tr>
              ) : error ? (
                <tr><td colSpan={10} className="p-6 text-center text-red-600">{error}</td></tr>
              ) : payments.length === 0 ? (
                <tr><td colSpan={10} className="p-6 text-center text-slate-500 dark:text-slate-400">No payments found.</td></tr>
              ) : (
                payments.map((p) => (
                  <tr key={p.id} className={`border-b border-slate-100 last:border-0 dark:border-slate-700 ${p.is_void ? 'opacity-60' : ''}`}>
                    <td className="px-4 py-3">
                      {formatDate(p.payment_date)}
                      {p.is_late && !p.is_void && <span className="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-700 dark:bg-amber-900/30 dark:text-amber-300">Late</span>}
                      {p.is_void && <span className="ml-1 rounded bg-red-100 px-1.5 py-0.5 text-xs text-red-700 dark:bg-red-900/30 dark:text-red-300">Voided</span>}
                    </td>
                    <td className="px-4 py-3">
                      <Link to={`/contributions/${p.contribution_id}`} className="font-medium text-brand-600 underline-offset-4 hover:underline dark:text-brand-300">
                        {fullName(p)}
                      </Link>
                      <p className="font-mono text-xs text-slate-500 dark:text-slate-400">{p.member_number}</p>
                    </td>
                    <td className="px-4 py-3">{periodLabel(p)}</td>
                    <td className="px-4 py-3">{p.number_of_heads_snapshot}</td>
                    <td className="px-4 py-3">{formatPeso(p.expected_amount)}</td>
                    <td className={`px-4 py-3 font-semibold ${p.is_void ? 'line-through' : ''}`}>{formatPeso(p.amount)}</td>
                    <td className="px-4 py-3">{METHOD_LABELS[p.payment_method] || p.payment_method}</td>
                    <td className="px-4 py-3">{p.reference_number || '—'}</td>
                    <td className="px-4 py-3"><ReceiptButton kind="contribution" payment={p} /></td>
                    <td className="px-4 py-3">{p.recorded_by_username}</td>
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
