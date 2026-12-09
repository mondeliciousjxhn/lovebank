import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { getMyLoan } from '../../services/loanApi';
import { getErrorMessage } from '../../utils/errors';
import { formatPeso, formatDate, interestLabel, METHOD_LABELS } from '../../utils/format';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import SummaryCard from '../../components/common/SummaryCard.jsx';
import InstallmentTable from '../../components/loans/InstallmentTable.jsx';
import { PageSkeleton } from '../../components/common/Skeleton.jsx';
import ReceiptButton from '../../components/documents/ReceiptButton.jsx';

export default function MyLoanDetailsPage() {
  const { id } = useParams();
  const [detail, setDetail] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    getMyLoan(id).then(setDetail).catch((err) => setError(getErrorMessage(err)));
  }, [id]);

  if (error) {
    return (
      <div className="space-y-3">
        <p className="text-red-600">{error}</p>
        <Link to="/my/loans" className="text-sm font-medium text-brand-600 underline-offset-4 hover:underline dark:text-brand-300">Back to my loans</Link>
      </div>
    );
  }
  if (!detail) return <PageSkeleton />;
  const { loan, schedule, payments, adjustments } = detail;

  return (
    <div className="space-y-6">
      <Link to="/my/loans" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:underline dark:text-slate-400">
        <ArrowLeft className="h-4 w-4" /> Back to my loans
      </Link>
      <h1 className="flex flex-wrap items-center gap-3 text-3xl"><span className="font-mono">{loan.loan_reference}</span> <StatusBadge status={loan.status} /></h1>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <SummaryCard label="Balance" value={loan.status === 'cancelled' ? '—' : formatPeso(loan.balance)} />
        <SummaryCard label="Total to repay" value={formatPeso(loan.total_payable)} hint={`${formatPeso(loan.principal_amount)} + ${formatPeso(loan.interest_amount)} interest`} />
        <SummaryCard label="Paid" value={formatPeso(loan.amount_paid)} />
        <SummaryCard label="Next due" value={schedule.nextDue ? formatPeso(schedule.nextDue.amount) : '—'}
          hint={schedule.nextDue ? `on ${formatDate(schedule.nextDue.due_date)}` : undefined} />
      </div>

      <p className="text-sm text-slate-500 dark:text-slate-400">
        {interestLabel(loan.interest_method, loan.interest_rate)} · {loan.loan_term_months} months · Loan date {formatDate(loan.loan_date)}
        {loan.release_date && <> · Released {formatDate(loan.release_date)}</>}
      </p>

      <InstallmentTable schedule={schedule} />

      <section className="overflow-hidden rounded-2xl bg-white shadow dark:bg-slate-800">
        <h2 className="p-6 pb-3 font-semibold">Payments</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-y border-slate-200 text-xs uppercase text-slate-500 dark:border-slate-700 dark:text-slate-400">
              <tr><th className="px-6 py-2">Paid on</th><th className="px-6 py-2">Amount</th><th className="px-6 py-2">Method</th><th className="px-6 py-2">Reference</th><th className="px-6 py-2">Receipt</th></tr>
            </thead>
            <tbody>
              {payments.length === 0 ? (
                <tr><td colSpan={5} className="px-6 py-4 text-slate-500 dark:text-slate-400">No payments yet.</td></tr>
              ) : payments.map((p) => (
                <tr key={p.id} className={`border-b border-slate-100 last:border-0 dark:border-slate-700 ${p.is_void ? 'opacity-60' : ''}`}>
                  <td className="px-6 py-2">{formatDate(p.payment_date)}{p.is_void && <span className="ml-1 text-xs text-red-600">(voided)</span>}</td>
                  <td className={`px-6 py-2 font-semibold ${p.is_void ? 'line-through' : ''}`}>{formatPeso(p.amount)}</td>
                  <td className="px-6 py-2">{METHOD_LABELS[p.payment_method] || p.payment_method}</td>
                  <td className="px-6 py-2">{p.reference_number || '—'}</td>
                  <td className="px-6 py-2"><ReceiptButton kind="loan" payment={p} mine /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {adjustments.some((a) => !a.is_void) && (
        <section className="rounded-2xl bg-white p-6 shadow dark:bg-slate-800">
          <h2 className="mb-3 font-semibold">Adjustments</h2>
          <ul className="space-y-1 text-sm">
            {adjustments.filter((a) => !a.is_void).map((a) => (
              <li key={a.id}>{Number(a.amount) > 0 ? `Reduced by ${formatPeso(a.amount)}` : `Added ${formatPeso(Math.abs(Number(a.amount)))}`} — {a.reason}</li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
