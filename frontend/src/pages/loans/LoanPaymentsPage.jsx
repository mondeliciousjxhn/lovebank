import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search } from 'lucide-react';
import { listLoanPayments } from '../../services/loanApi';
import { getErrorMessage } from '../../utils/errors';
import { formatPeso, formatDate, fullName, METHOD_LABELS } from '../../utils/format';
import { inputClass } from '../../utils/styles';
import Pagination from '../../components/common/Pagination.jsx';
import { SkeletonLines } from '../../components/common/Skeleton.jsx';
import ReceiptButton from '../../components/documents/ReceiptButton.jsx';

const PAGE_SIZE = 15;

export default function LoanPaymentsPage() {
  const [filters, setFilters] = useState({ from: '', to: '', includeVoid: false });
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => { setQ(search.trim()); setPage(1); }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    listLoanPayments({
      q: q || undefined,
      from: filters.from || undefined,
      to: filters.to || undefined,
      include_void: filters.includeVoid ? 'true' : undefined,
      page,
      limit: PAGE_SIZE,
    })
      .then((result) => { if (!cancelled) { setData(result); setError(''); } })
      .catch((err) => !cancelled && setError(getErrorMessage(err)))
      .finally(() => !cancelled && setLoading(false));
    return () => { cancelled = true; };
  }, [q, filters, page]);

  const setFilter = (name) => (event) => {
    const value = event.target.type === 'checkbox' ? event.target.checked : event.target.value;
    setFilters((f) => ({ ...f, [name]: value }));
    setPage(1);
  };

  const payments = data?.payments || [];

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-3xl">Loan Payments</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">Every loan repayment received.</p>
      </div>

      <div className="grid gap-3 rounded-2xl bg-white p-4 shadow dark:bg-slate-800 sm:grid-cols-2 xl:grid-cols-5">
        <div className="relative sm:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input className={`${inputClass} pl-9`} placeholder="Search name, member no. or loan reference"
            value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search payments" />
        </div>
        <input type="date" className={inputClass} value={filters.from} onChange={setFilter('from')} aria-label="Paid from" title="Paid from" />
        <input type="date" className={inputClass} value={filters.to} onChange={setFilter('to')} aria-label="Paid until" title="Paid until" />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={filters.includeVoid} onChange={setFilter('includeVoid')} /> Show voided
        </label>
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
                <th className="px-4 py-3">Paid on</th><th className="px-4 py-3">Loan</th><th className="px-4 py-3">Member</th>
                <th className="px-4 py-3">Amount</th><th className="px-4 py-3">Method</th><th className="px-4 py-3">Reference</th><th className="px-4 py-3">Receipt</th><th className="px-4 py-3">Recorded by</th>
              </tr>
            </thead>
            <tbody>
              {loading && payments.length === 0 ? (
                <tr><td colSpan={8} className="p-6 text-center"><SkeletonLines /></td></tr>
              ) : error ? (
                <tr><td colSpan={8} className="p-6 text-center text-red-600">{error}</td></tr>
              ) : payments.length === 0 ? (
                <tr><td colSpan={8} className="p-6 text-center text-slate-500 dark:text-slate-400">No payments found.</td></tr>
              ) : payments.map((p) => (
                <tr key={p.id} className={`border-b border-slate-100 last:border-0 dark:border-slate-700 ${p.is_void ? 'opacity-60' : ''}`}>
                  <td className="px-4 py-3">
                    {formatDate(p.payment_date)}
                    {p.is_void && <span className="ml-1 rounded bg-red-100 px-1.5 py-0.5 text-xs text-red-700 dark:bg-red-900/30 dark:text-red-300">Voided</span>}
                  </td>
                  <td className="px-4 py-3"><Link to={`/loans/${p.loan_id}`} className="font-mono text-brand-600 underline-offset-4 hover:underline dark:text-brand-300">{p.loan_reference}</Link></td>
                  <td className="px-4 py-3">{fullName(p)}<p className="font-mono text-xs text-slate-500 dark:text-slate-400">{p.member_number}</p></td>
                  <td className={`px-4 py-3 font-semibold ${p.is_void ? 'line-through' : ''}`}>{formatPeso(p.amount)}</td>
                  <td className="px-4 py-3">{METHOD_LABELS[p.payment_method] || p.payment_method}</td>
                  <td className="px-4 py-3">{p.reference_number || '—'}</td>
                  <td className="px-4 py-3"><ReceiptButton kind="loan" payment={p} /></td>
                  <td className="px-4 py-3">{p.recorded_by_username}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {data?.pagination && (
          <Pagination page={data.pagination.page} totalPages={data.pagination.totalPages}
            total={data.pagination.total} limit={data.pagination.limit} onPageChange={setPage} />
        )}
      </div>
    </div>
  );
}
