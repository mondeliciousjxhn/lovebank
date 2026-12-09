import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, Plus } from 'lucide-react';
import { listLoans } from '../../services/loanApi';
import { getErrorMessage } from '../../utils/errors';
import { formatPeso, formatDate } from '../../utils/format';
import StatusBadge from '../common/StatusBadge.jsx';

// All loans of one member, shown on the member details page.
export default function MemberLoansPanel({ memberId, memberActive }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    listLoans({ member_id: memberId, limit: 50 })
      .then(setData)
      .catch((err) => setError(getErrorMessage(err)));
  }, [memberId]);

  const rows = data?.loans;
  return (
    <section className="overflow-hidden rounded-2xl bg-white shadow dark:bg-slate-800">
      <div className="flex flex-wrap items-center justify-between gap-2 p-6 pb-3">
        <div>
          <h2 className="font-semibold">Loans</h2>
          {data && (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Outstanding {formatPeso(data.summary.total_outstanding)} · Released {formatPeso(data.summary.total_released)} · Repaid {formatPeso(data.summary.total_repaid)}
            </p>
          )}
        </div>
        {memberActive && (
          <Link to={`/loans/new?member_id=${memberId}`}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium hover:bg-slate-100 dark:border-slate-600 dark:hover:bg-slate-700">
            <Plus className="h-4 w-4" /> New loan
          </Link>
        )}
      </div>
      {error ? (
        <p className="px-6 pb-6 text-sm text-red-600">{error}</p>
      ) : !rows ? (
        <div className="px-6 pb-6"><Loader2 className="h-5 w-5 animate-spin text-brand-600 dark:text-brand-300" /></div>
      ) : rows.length === 0 ? (
        <p className="px-6 pb-6 text-sm text-slate-500 dark:text-slate-400">No loans yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-y border-slate-200 text-xs uppercase text-slate-500 dark:border-slate-700 dark:text-slate-400">
              <tr>
                <th className="px-6 py-2">Reference</th>
                <th className="px-6 py-2">Loan date</th>
                <th className="px-6 py-2">Principal</th>
                <th className="px-6 py-2">Total</th>
                <th className="px-6 py-2">Balance</th>
                <th className="px-6 py-2">Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((l) => (
                <tr key={l.id} className="border-b border-slate-100 last:border-0 dark:border-slate-700">
                  <td className="px-6 py-2">
                    <Link to={`/loans/${l.id}`} className="font-mono text-brand-600 underline-offset-4 hover:underline dark:text-brand-300">{l.loan_reference}</Link>
                  </td>
                  <td className="px-6 py-2">{formatDate(l.loan_date)}</td>
                  <td className="px-6 py-2">{formatPeso(l.principal_amount)}</td>
                  <td className="px-6 py-2">{formatPeso(l.total_payable)}</td>
                  <td className="px-6 py-2">{l.status === 'cancelled' ? '—' : formatPeso(l.balance)}</td>
                  <td className="px-6 py-2"><StatusBadge status={l.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
