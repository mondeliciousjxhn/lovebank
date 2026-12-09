import { formatPeso, formatDate } from '../../utils/format';
import StatusBadge from '../common/StatusBadge.jsx';

// The monthly instalment schedule with what is paid on each instalment.
export default function InstallmentTable({ schedule }) {
  if (!schedule) return null;
  return (
    <section className="overflow-hidden rounded-2xl bg-white shadow dark:bg-slate-800">
      <div className="p-6 pb-3">
        <h2 className="font-semibold">Instalment schedule</h2>
        {schedule.projected && (
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Expected schedule. The final dates are counted from the release date when the loan is released.
          </p>
        )}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-y border-slate-200 text-xs uppercase text-slate-500 dark:border-slate-700 dark:text-slate-400">
            <tr>
              <th className="px-6 py-2">#</th>
              <th className="px-6 py-2">Due date</th>
              <th className="px-6 py-2">Principal</th>
              <th className="px-6 py-2">Interest</th>
              <th className="px-6 py-2">Amount due</th>
              <th className="px-6 py-2">Paid</th>
              <th className="px-6 py-2">Remaining</th>
              <th className="px-6 py-2">Status</th>
            </tr>
          </thead>
          <tbody>
            {schedule.installments.map((i) => (
              <tr key={i.installment_number} className="border-b border-slate-100 last:border-0 dark:border-slate-700">
                <td className="px-6 py-2">{i.installment_number}</td>
                <td className="px-6 py-2">{formatDate(i.due_date)}</td>
                <td className="px-6 py-2">{formatPeso(i.principal_due)}</td>
                <td className="px-6 py-2">{formatPeso(i.interest_due)}</td>
                <td className="px-6 py-2 font-medium">{formatPeso(i.amount_due)}</td>
                <td className="px-6 py-2">{formatPeso(i.paid)}</td>
                <td className="px-6 py-2">{formatPeso(i.remaining)}</td>
                <td className="px-6 py-2">
                  {schedule.projected ? <span className="text-xs text-slate-400">Not released</span> : <StatusBadge status={i.status} />}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
