import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, UserPlus, ChevronUp, ChevronDown } from 'lucide-react';
import { listMembers } from '../../services/memberApi';
import { getErrorMessage } from '../../utils/errors';
import { formatDate, fullName } from '../../utils/format';
import { inputClass, primaryButton } from '../../utils/styles';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import Pagination from '../../components/common/Pagination.jsx';
import { SkeletonLines } from '../../components/common/Skeleton.jsx';

const PAGE_SIZE = 10;

export default function MembersListPage() {
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [sort, setSort] = useState('name');
  const [order, setOrder] = useState('asc');
  const [page, setPage] = useState(1);

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Wait until the user stops typing before searching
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
    listMembers({
      q: q || undefined,
      status: status || undefined,
      sort,
      order,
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
  }, [q, status, sort, order, page]);

  const toggleSort = (column) => {
    if (sort === column) {
      setOrder((o) => (o === 'asc' ? 'desc' : 'asc'));
    } else {
      setSort(column);
      setOrder('asc');
    }
    setPage(1);
  };

  const SortHeader = ({ column, children }) => (
    <button className="inline-flex items-center gap-1 font-semibold uppercase" onClick={() => toggleSort(column)}>
      {children}
      {sort === column && (order === 'asc' ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />)}
    </button>
  );

  const members = data?.members || [];
  const pagination = data?.pagination;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl">All Members</h1>
        <Link to="/members/new" className={primaryButton}>
          <UserPlus className="h-4 w-4" /> Register Member
        </Link>
      </div>

      <div className="flex flex-col gap-3 rounded-2xl bg-white p-4 shadow dark:bg-slate-800 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            className={`${inputClass} pl-9`}
            placeholder="Search by name or member number"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search members"
          />
        </div>
        <select
          className={`${inputClass} sm:w-44`}
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
          aria-label="Filter by status"
        >
          <option value="">All statuses</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>
      </div>

      <div className="overflow-hidden rounded-2xl bg-white shadow dark:bg-slate-800">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3"><SortHeader column="member_number">Member No.</SortHeader></th>
                <th className="px-4 py-3"><SortHeader column="name">Name</SortHeader></th>
                <th className="px-4 py-3"><SortHeader column="heads">Heads</SortHeader></th>
                <th className="px-4 py-3 font-semibold uppercase">Contact</th>
                <th className="px-4 py-3 font-semibold uppercase">Status</th>
                <th className="px-4 py-3"><SortHeader column="date_registered">Registered</SortHeader></th>
              </tr>
            </thead>
            <tbody>
              {loading && members.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-6 text-center">
                    <SkeletonLines />
                  </td>
                </tr>
              ) : error ? (
                <tr><td colSpan={6} className="p-6 text-center text-red-600">{error}</td></tr>
              ) : members.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-6 text-center text-slate-500 dark:text-slate-400">
                    No members found.
                  </td>
                </tr>
              ) : (
                members.map((m) => (
                  <tr key={m.id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-700/40">
                    <td className="px-4 py-3 font-mono text-xs">{m.member_number}</td>
                    <td className="px-4 py-3">
                      <Link to={`/members/${m.id}`} className="font-medium text-brand-600 underline-offset-4 hover:underline dark:text-brand-300">
                        {fullName(m)}
                      </Link>
                    </td>
                    <td className="px-4 py-3">{m.number_of_heads}</td>
                    <td className="px-4 py-3">{m.contact_number || '—'}</td>
                    <td className="px-4 py-3"><StatusBadge status={m.status} /></td>
                    <td className="px-4 py-3">{formatDate(m.date_registered)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {pagination && (
          <Pagination
            page={pagination.page}
            totalPages={pagination.totalPages}
            total={pagination.total}
            limit={pagination.limit}
            onPageChange={setPage}
          />
        )}
      </div>
    </div>
  );
}
