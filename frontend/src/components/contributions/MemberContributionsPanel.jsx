import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { listContributions } from '../../services/contributionApi';
import { getErrorMessage } from '../../utils/errors';
import { formatPeso, periodLabel } from '../../utils/format';
import StatusBadge from '../common/StatusBadge.jsx';

// The most recent cutoffs of one member, shown on the member details page.
export default function MemberContributionsPanel({ memberId }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    listContributions({ member_id: memberId, limit: 12 })
      .then((data) => setRows(data.contributions))
      .catch((err) => setError(getErrorMessage(err)));
  }, [memberId]);

  return (
    <section className="overflow-hidden rounded-2xl bg-white shadow dark:bg-slate-800">
      <h2 className="p-6 pb-3 font-semibold">Recent contributions</h2>
      {error ? (
        <p className="px-6 pb-6 text-sm text-red-600">{error}</p>
      ) : !rows ? (
        <div className="px-6 pb-6"><Loader2 className="h-5 w-5 animate-spin text-brand-600 dark:text-brand-300" /></div>
      ) : rows.length === 0 ? (
        <p className="px-6 pb-6 text-sm text-slate-500 dark:text-slate-400">No cutoff records yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-y border-slate-200 text-xs uppercase text-slate-500 dark:border-slate-700 dark:text-slate-400">
              <tr>
                <th className="px-6 py-2">Cutoff</th>
                <th className="px-6 py-2">Expected</th>
                <th className="px-6 py-2">Paid</th>
                <th className="px-6 py-2">Balance</th>
                <th className="px-6 py-2">Status</th>
                <th className="px-6 py-2" />
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.id} className="border-b border-slate-100 last:border-0 dark:border-slate-700">
                  <td className="px-6 py-2">{periodLabel(c)}</td>
                  <td className="px-6 py-2">{formatPeso(c.expected_amount)}</td>
                  <td className="px-6 py-2">{formatPeso(c.actual_amount)}</td>
                  <td className="px-6 py-2">{formatPeso(c.balance)}</td>
                  <td className="px-6 py-2"><StatusBadge status={c.status} /></td>
                  <td className="px-6 py-2">
                    <Link to={`/contributions/${c.id}`} className="text-brand-600 underline-offset-4 hover:underline dark:text-brand-300">View</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
