import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, Plus } from 'lucide-react';
import { listLoans } from '../../services/loanApi';
import { getErrorMessage } from '../../utils/errors';
import { formatPeso, formatDate, fullName } from '../../utils/format';
import { inputClass, primaryButton } from '../../utils/styles';
import Pagination from '../../components/common/Pagination.jsx';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import SummaryCard from '../../components/common/SummaryCard.jsx';
import { SkeletonLines } from '../../components/common/Skeleton.jsx';

const PAGE_SIZE = 15;

export default function LoansListPage() {
  const [filters, setFilters] = useState({ status: '', from: '', to: '' });
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState('loan_date:desc');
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
    const [sortField, order] = sort.split(':');
    listLoans({
      q: q || undefined,
      status: filters.status || undefined,
      from: filters.from || undefined,
      to: filters.to || undefined,
      sort: sortField,
      order,
      page,
      limit: PAGE_SIZE,
    })
      .then((result) => { if (!cancelled) { setData(result); setError(''); } })
      .catch((err) => !cancelled && setError(getErrorMessage(err)))
      .finally(() => !cancelled && setLoading(false));
    return () => { cancelled = true; };
  }, [q, filters, sort, page]);

  const setFilter = (name) => (event) => {
    setFilters((f) => ({ ...f, [name]: event.target.value }));
    setPage(1);
  };

  const loans = data?.loans || [];
  const s = data?.summary;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl">All Loans</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">Every loan, with what has been paid and what is still owed.</p>
        </div>
        <Link to="/loans/new" className={primaryButton}><Plus className="h-4 w-4" /> Register loan</Link>
      </div>

      {s && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 2xl:grid-cols-5">
          <SummaryCard label="Outstanding" value={formatPeso(s.total_outstanding)} hint={`${s.active} active loan(s)`} />
          <SummaryCard label="Released" value={formatPeso(s.total_released)} />
          <SummaryCard label="Repaid" value={formatPeso(s.total_repaid)} />
          <SummaryCard label="Overdue" value={s.overdue} tone={s.overdue ? 'text-red-600' : ''} />
          <SummaryCard label="Pending release" value={s.pending} />
        </div>
      )}

      <div className="grid gap-3 rounded-2xl bg-white p-4 shadow dark:bg-slate-800 sm:grid-cols-2 xl:grid-cols-5">
        <div className="relative sm:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input className={`${inputClass} pl-9`} placeholder="Search name, member no. or loan reference"
            value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search loans" />
        </div>
        <select className={inputClass} value={filters.status} onChange={setFilter('status')} aria-label="Status">
          <option value="">All statuses</option>
          <option value="active">Active (released, not fully paid)</option>
          <option value="pending">Pending</option>
          <option value="released">Released</option>
          <option value="partially_paid">Partially Paid</option>
          <option value="overdue">Overdue</option>
          <option value="fully_paid">Fully Paid</option>
          <option value="cancelled">Cancelled</option>
        </select>
        <select className={inputClass} value={sort} onChange={(e) => { setSort(e.target.value); setPage(1); }} aria-label="Sort">
          <option value="loan_date:desc">Newest first</option>
          <option value="loan_date:asc">Oldest first</option>
          <option value="due_date:asc">Due date</option>
          <option value="balance:desc">Largest balance</option>
          <option value="name:asc">Name A–Z</option>
        </select>
        <div className="grid grid-cols-2 gap-2 sm:col-span-2 xl:col-span-1">
          <input type="date" className={inputClass} value={filters.from} onChange={setFilter('from')} aria-label="Loan date from" title="Loan date from" />
          <input type="date" className={inputClass} value={filters.to} onChange={setFilter('to')} aria-label="Loan date to" title="Loan date to" />
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl bg-white shadow dark:bg-slate-800">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500 dark:border-slate-700 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3">Reference</th>
                <th className="px-4 py-3">Member</th>
                <th className="px-4 py-3">Loan date</th>
                <th className="px-4 py-3">Principal</th>
                <th className="px-4 py-3">Total</th>
                <th className="px-4 py-3">Paid</th>
                <th className="px-4 py-3">Balance</th>
                <th className="px-4 py-3">Due</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody>
              {loading && loans.length === 0 ? (
                <tr><td colSpan={9} className="p-6 text-center"><SkeletonLines /></td></tr>
              ) : error ? (
                <tr><td colSpan={9} className="p-6 text-center text-red-600">{error}</td></tr>
              ) : loans.length === 0 ? (
                <tr><td colSpan={9} className="p-6 text-center text-slate-500 dark:text-slate-400">No loans found.</td></tr>
              ) : (
                loans.map((l) => (
                  <tr key={l.id} className="border-b border-slate-100 last:border-0 dark:border-slate-700">
                    <td className="px-4 py-3">
                      <Link to={`/loans/${l.id}`} className="font-mono font-medium text-brand-600 underline-offset-4 hover:underline dark:text-brand-300">{l.loan_reference}</Link>
                    </td>
                    <td className="px-4 py-3">
                      {fullName(l)}
                      <p className="font-mono text-xs text-slate-500 dark:text-slate-400">{l.member_number}</p>
                    </td>
                    <td className="px-4 py-3">{formatDate(l.loan_date)}</td>
                    <td className="px-4 py-3">{formatPeso(l.principal_amount)}</td>
                    <td className="px-4 py-3">{formatPeso(l.total_payable)}</td>
                    <td className="px-4 py-3">{formatPeso(l.amount_paid)}</td>
                    <td className="px-4 py-3 font-semibold">{l.status === 'cancelled' ? '—' : formatPeso(l.balance)}</td>
                    <td className="px-4 py-3">{formatDate(l.due_date)}</td>
                    <td className="px-4 py-3"><StatusBadge status={l.status} /></td>
                  </tr>
                ))
              )}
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
