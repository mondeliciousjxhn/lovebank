import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { listLoans } from '../../services/loanApi';
import { getLoanSettings } from '../../services/settingsApi';
import { getErrorMessage } from '../../utils/errors';
import { formatPeso, formatDate, formatDateTime, fullName } from '../../utils/format';
import Pagination from '../../components/common/Pagination.jsx';
import Notice from '../../components/common/Notice.jsx';
import LoanApprovalButtons from '../../components/loans/LoanApprovalButtons.jsx';
import { SkeletonLines } from '../../components/common/Skeleton.jsx';
import useAuth from '../../hooks/useAuth';

const PAGE_SIZE = 15;

// Loans waiting for approval (Admin and Moderator). Oldest first.
export default function LoanApprovalsPage() {
  const { user } = useAuth();
  const [required, setRequired] = useState(null);
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    getLoanSettings().then((s) => setRequired(!!s.loanApprovalRequired)).catch(() => setRequired(null));
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await listLoans({ status: 'pending', sort: 'loan_date', order: 'asc', page, limit: PAGE_SIZE }));
      setError('');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => { load(); }, [load]);

  const rows = data?.loans || [];
  const done = async (_detail, message) => {
    setNotice(message);
    await load();
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-3xl">Loan Approvals</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Loans registered by staff that are waiting for approval before release.
          {data && <span className="font-semibold"> {data.pagination.total} waiting.</span>}
        </p>
      </div>
      <Notice message={notice} onClose={() => setNotice('')} />

      {required === false && (
        <p role="status" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-900/30 dark:text-amber-200">
          Approval is switched off, so loans can be released straight away from the loan page.
          {user?.role === 'admin'
            ? <> Turn it on in <Link to="/loans/settings" className="font-medium underline underline-offset-4">Loan Settings</Link>.</>
            : ' An Admin can turn it on in Loan Settings.'}
        </p>
      )}

      <div className="overflow-hidden rounded-2xl bg-white shadow dark:bg-slate-800">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500 dark:border-slate-700 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3">Loan</th><th className="px-4 py-3">Member</th><th className="px-4 py-3">Principal</th>
                <th className="px-4 py-3">Total payable</th><th className="px-4 py-3">Loan date</th><th className="px-4 py-3">Registered by</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {loading && rows.length === 0 ? (
                <tr><td colSpan={7} className="p-6 text-center"><SkeletonLines /></td></tr>
              ) : error ? (
                <tr><td colSpan={7} className="p-6 text-center text-red-600">{error}</td></tr>
              ) : rows.length === 0 ? (
                <tr><td colSpan={7} className="p-6 text-center text-slate-500 dark:text-slate-400">No loans are waiting for approval.</td></tr>
              ) : rows.map((l) => (
                <tr key={l.id} className="border-b border-slate-100 last:border-0 dark:border-slate-700">
                  <td className="px-4 py-3">
                    <Link to={`/loans/${l.id}`} className="font-mono text-brand-600 underline-offset-4 hover:underline dark:text-brand-300">{l.loan_reference}</Link>
                  </td>
                  <td className="px-4 py-3">
                    <Link to={`/members/${l.member_id}`} className="text-brand-600 underline-offset-4 hover:underline dark:text-brand-300">{fullName(l)}</Link>
                    <p className="font-mono text-xs text-slate-500 dark:text-slate-400">{l.member_number}</p>
                  </td>
                  <td className="px-4 py-3 font-semibold">{formatPeso(l.principal_amount)}</td>
                  <td className="px-4 py-3">{formatPeso(l.total_payable)} <span className="text-xs text-slate-500 dark:text-slate-400">· {l.loan_term_months} mo</span></td>
                  <td className="px-4 py-3">{formatDate(l.loan_date)}</td>
                  <td className="px-4 py-3">{l.registered_by_username}<p className="text-xs text-slate-500 dark:text-slate-400">{formatDateTime(l.created_at)}</p></td>
                  <td className="whitespace-nowrap px-4 py-3 text-right">
                    <LoanApprovalButtons loan={l} compact onDone={done} />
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
    </div>
  );
}
