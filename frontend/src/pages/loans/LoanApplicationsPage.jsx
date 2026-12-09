import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import { listApplications, rejectApplication } from '../../services/loanApi';
import { getErrorMessage } from '../../utils/errors';
import { formatPeso, formatDateTime, fullName } from '../../utils/format';
import { inputClass } from '../../utils/styles';
import Pagination from '../../components/common/Pagination.jsx';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import Notice from '../../components/common/Notice.jsx';
import ReasonModal from '../../components/common/ReasonModal.jsx';
import ApproveApplicationModal from '../../components/loans/ApproveApplicationModal.jsx';
import { SkeletonLines } from '../../components/common/Skeleton.jsx';

const PAGE_SIZE = 15;

export default function LoanApplicationsPage() {
  const navigate = useNavigate();
  const [status, setStatus] = useState('submitted');
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [modal, setModal] = useState(null);

  useEffect(() => {
    const timer = setTimeout(() => { setQ(search.trim()); setPage(1); }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await listApplications({ status: status || undefined, q: q || undefined, page, limit: PAGE_SIZE }));
      setError('');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [status, q, page]);

  useEffect(() => { load(); }, [load]);

  const rows = data?.applications || [];

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-3xl">Loan Applications</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Requests sent by members. {data && <span className="font-semibold">{data.waiting} waiting for review.</span>}
        </p>
      </div>
      <Notice message={notice} onClose={() => setNotice('')} />

      <div className="grid gap-3 rounded-2xl bg-white p-4 shadow dark:bg-slate-800 sm:grid-cols-3">
        <div className="relative sm:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input className={`${inputClass} pl-9`} placeholder="Search name or member number" value={search}
            onChange={(e) => setSearch(e.target.value)} aria-label="Search applications" />
        </div>
        <select className={inputClass} value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} aria-label="Status">
          <option value="submitted">Waiting for review</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
          <option value="withdrawn">Withdrawn</option>
          <option value="">All</option>
        </select>
      </div>

      <div className="overflow-hidden rounded-2xl bg-white shadow dark:bg-slate-800">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500 dark:border-slate-700 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3">Sent</th><th className="px-4 py-3">Member</th><th className="px-4 py-3">Amount</th>
                <th className="px-4 py-3">Term</th><th className="px-4 py-3">Purpose</th><th className="px-4 py-3">Status</th><th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {loading && rows.length === 0 ? (
                <tr><td colSpan={7} className="p-6 text-center"><SkeletonLines /></td></tr>
              ) : error ? (
                <tr><td colSpan={7} className="p-6 text-center text-red-600">{error}</td></tr>
              ) : rows.length === 0 ? (
                <tr><td colSpan={7} className="p-6 text-center text-slate-500 dark:text-slate-400">No applications.</td></tr>
              ) : rows.map((a) => (
                <tr key={a.id} className="border-b border-slate-100 last:border-0 dark:border-slate-700">
                  <td className="px-4 py-3">{formatDateTime(a.created_at)}</td>
                  <td className="px-4 py-3">
                    <Link to={`/members/${a.member_id}`} className="text-brand-600 underline-offset-4 hover:underline dark:text-brand-300">{fullName(a)}</Link>
                    <p className="font-mono text-xs text-slate-500 dark:text-slate-400">{a.member_number}</p>
                  </td>
                  <td className="px-4 py-3 font-semibold">{formatPeso(a.requested_amount)}</td>
                  <td className="px-4 py-3">{a.term_months} mo</td>
                  <td className="max-w-xs px-4 py-3">{a.purpose}</td>
                  <td className="px-4 py-3">
                    <StatusBadge status={a.status} />
                    {a.review_note && <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{a.review_note}</p>}
                    {a.loan_id && <Link to={`/loans/${a.loan_id}`} className="block text-xs text-brand-600 underline-offset-4 hover:underline dark:text-brand-300">{a.loan_reference}</Link>}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right">
                    {a.status === 'submitted' && (
                      <>
                        <button className="mr-3 text-sm font-medium text-brand-600 underline-offset-4 hover:underline dark:text-brand-300" onClick={() => setModal({ type: 'approve', item: a })}>Approve</button>
                        <button className="text-sm font-medium text-red-600 hover:underline" onClick={() => setModal({ type: 'reject', item: a })}>Reject</button>
                      </>
                    )}
                  </td>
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

      {modal?.type === 'approve' && (
        <ApproveApplicationModal application={modal.item} onClose={() => setModal(null)}
          onSaved={(result) => navigate(`/loans/${result.loanId}`, { state: { notice: 'Application approved. The loan was created.' } })} />
      )}
      {modal?.type === 'reject' && (
        <ReasonModal title="Reject application" confirmLabel="Reject" label="Reason (the member will see it)"
          message={`${fullName(modal.item)} asked for ${formatPeso(modal.item.requested_amount)}.`}
          onClose={() => setModal(null)}
          onSubmit={async (note) => {
            await rejectApplication(modal.item.id, note);
            setModal(null);
            setNotice('Application rejected.');
            await load();
          }} />
      )}
    </div>
  );
}
