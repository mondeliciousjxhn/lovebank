import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { ArrowLeft, Banknote, HandCoins, SlidersHorizontal, Ban } from 'lucide-react';
import { getLoan, voidLoanPayment, voidLoanAdjustment, cancelLoan } from '../../services/loanApi';
import { getErrorMessage } from '../../utils/errors';
import { formatPeso, formatDate, formatDateTime, fullName, interestLabel, METHOD_LABELS } from '../../utils/format';
import { secondaryButton } from '../../utils/styles';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import Notice from '../../components/common/Notice.jsx';
import ReasonModal from '../../components/common/ReasonModal.jsx';
import InstallmentTable from '../../components/loans/InstallmentTable.jsx';
import RecordLoanPaymentModal from '../../components/loans/RecordLoanPaymentModal.jsx';
import AdjustmentModal from '../../components/loans/AdjustmentModal.jsx';
import ReleaseLoanModal from '../../components/loans/ReleaseLoanModal.jsx';
import { PageSkeleton } from '../../components/common/Skeleton.jsx';
import ReceiptButton from '../../components/documents/ReceiptButton.jsx';
import LoanApprovalButtons from '../../components/loans/LoanApprovalButtons.jsx';

const OPEN = ['released', 'partially_paid', 'overdue'];
const LEDGER_LABELS = {
  loan_release_out: 'Loan release',
  loan_repayment_in: 'Loan repayment',
};

function Field({ label, children }) {
  return (
    <div>
      <dt className="text-xs uppercase text-slate-500 dark:text-slate-400">{label}</dt>
      <dd className="mt-0.5 text-sm">{children ?? '—'}</dd>
    </div>
  );
}

export default function LoanDetailsPage() {
  const { id } = useParams();
  const location = useLocation();
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(location.state?.notice || '');
  const [modal, setModal] = useState(null); // { type, item }

  const load = useCallback(async () => {
    try {
      setDetail(await getLoan(id));
      setError('');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { setLoading(true); load(); }, [load]);

  const done = (message) => (newDetail) => {
    setModal(null);
    setDetail(newDetail);
    setNotice(message);
  };

  if (loading) return <PageSkeleton />;
  if (error || !detail) {
    return (
      <div className="space-y-3">
        <p className="text-red-600">{error || 'Loan not found.'}</p>
        <Link to="/loans" className="text-sm font-medium text-brand-600 underline-offset-4 hover:underline dark:text-brand-300">Back to loans</Link>
      </div>
    );
  }

  const { loan, schedule, payments, adjustments, ledger } = detail;
  const isOpen = OPEN.includes(loan.status);
  const canAdjust = isOpen || loan.status === 'fully_paid';
  const hasValidMoney = payments.some((p) => !p.is_void) || adjustments.some((a) => !a.is_void);
  const needsApproval = loan.status === 'pending' && !!detail.approvalRequired;
  const canCancel = !needsApproval && (loan.status === 'pending' || loan.status === 'approved' || (loan.release_date && loan.status !== 'cancelled' && !hasValidMoney));

  return (
    <div className="space-y-6">
      <Link to="/loans" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:underline dark:text-slate-400">
        <ArrowLeft className="h-4 w-4" /> Back to loans
      </Link>
      <Notice message={notice} onClose={() => setNotice('')} />

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="flex flex-wrap items-center gap-3 text-3xl">
            <span className="font-mono">{loan.loan_reference}</span> <StatusBadge status={loan.status} />
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            <Link to={`/members/${loan.member_id}`} className="text-brand-600 underline-offset-4 hover:underline dark:text-brand-300">{fullName(loan)}</Link>
            <span className="ml-2 font-mono">{loan.member_number}</span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {needsApproval && <LoanApprovalButtons loan={loan} onDone={(d, message) => { setDetail(d); setNotice(message); }} />}
          {!needsApproval && (loan.status === 'pending' || loan.status === 'approved') && (
            <button className={secondaryButton} onClick={() => setModal({ type: 'release' })}><Banknote className="h-4 w-4" /> Release</button>
          )}
          {isOpen && (
            <button className={secondaryButton} onClick={() => setModal({ type: 'pay' })}><HandCoins className="h-4 w-4" /> Record payment</button>
          )}
          {canAdjust && (
            <button className={secondaryButton} onClick={() => setModal({ type: 'adjust' })}><SlidersHorizontal className="h-4 w-4" /> Adjustment</button>
          )}
          {canCancel && (
            <button className={`${secondaryButton} text-red-600`} onClick={() => setModal({ type: 'cancel' })}><Ban className="h-4 w-4" /> Cancel loan</button>
          )}
        </div>
      </div>

      {needsApproval && (
        <p role="status" data-testid="awaiting-approval" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-900/30 dark:text-amber-200">
          Waiting for approval. An Admin or Moderator must approve this loan before it can be released.
        </p>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl bg-white p-4 shadow dark:bg-slate-800"><p className="text-xs uppercase text-slate-500 dark:text-slate-400">Balance</p><p className="mt-1 text-xl font-bold" data-testid="loan-balance">{loan.status === 'cancelled' ? '—' : formatPeso(loan.balance)}</p></div>
        <div className="rounded-2xl bg-white p-4 shadow dark:bg-slate-800"><p className="text-xs uppercase text-slate-500 dark:text-slate-400">Total payable</p><p className="mt-1 text-xl font-bold">{formatPeso(loan.total_payable)}</p></div>
        <div className="rounded-2xl bg-white p-4 shadow dark:bg-slate-800"><p className="text-xs uppercase text-slate-500 dark:text-slate-400">Paid</p><p className="mt-1 text-xl font-bold">{formatPeso(loan.amount_paid)}</p></div>
        <div className="rounded-2xl bg-white p-4 shadow dark:bg-slate-800">
          <p className="text-xs uppercase text-slate-500 dark:text-slate-400">Next due</p>
          <p className="mt-1 text-xl font-bold">{schedule.nextDue ? formatPeso(schedule.nextDue.amount) : '—'}</p>
          {schedule.nextDue && <p className="text-xs text-slate-500 dark:text-slate-400">#{schedule.nextDue.installment_number} on {formatDate(schedule.nextDue.due_date)}</p>}
        </div>
      </div>

      <section className="rounded-2xl bg-white p-6 shadow dark:bg-slate-800">
        <h2 className="mb-4 font-semibold">Loan summary</h2>
        <dl className="grid gap-4 sm:grid-cols-3 lg:grid-cols-4">
          <Field label="Principal">{formatPeso(loan.principal_amount)}</Field>
          <Field label="Interest">{formatPeso(loan.interest_amount)} <span className="text-xs text-slate-500">({interestLabel(loan.interest_method, loan.interest_rate)})</span></Field>
          <Field label="Term">{loan.loan_term_months} months</Field>
          <Field label="Adjustments (net)">{formatPeso(loan.adjustments_total)}</Field>
          <Field label="Loan date">{formatDate(loan.loan_date)}</Field>
          <Field label="Release date">{loan.release_date ? formatDate(loan.release_date) : 'Not released'}</Field>
          <Field label="Last due date">{formatDate(loan.due_date)}</Field>
          <Field label="Last payment">{loan.last_payment_date ? formatDate(loan.last_payment_date) : '—'}</Field>
          <Field label="Registered by">{loan.registered_by_username} · {formatDateTime(loan.created_at)}</Field>
          {loan.approved_by_username && <Field label="Approved by">{loan.approved_by_username} · {formatDateTime(loan.approved_at)}</Field>}
          <Field label="Released by">{loan.released_by_username}</Field>
          {loan.application_id && <Field label="From application">#{loan.application_id}</Field>}
          <Field label="Remarks">{loan.remarks}</Field>
          {loan.status === 'cancelled' && (
            <Field label="Cancelled">{loan.cancelled_by_username} · {formatDateTime(loan.cancelled_at)} — {loan.cancel_reason}</Field>
          )}
        </dl>
      </section>

      <InstallmentTable schedule={schedule} />

      <section className="overflow-hidden rounded-2xl bg-white shadow dark:bg-slate-800">
        <h2 className="p-6 pb-3 font-semibold">Payments</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-y border-slate-200 text-xs uppercase text-slate-500 dark:border-slate-700 dark:text-slate-400">
              <tr>
                <th className="px-6 py-2">Paid on</th><th className="px-6 py-2">Amount</th><th className="px-6 py-2">Method</th>
                <th className="px-6 py-2">Reference</th><th className="px-6 py-2">Receipt</th><th className="px-6 py-2">Recorded by</th><th className="px-6 py-2" />
              </tr>
            </thead>
            <tbody>
              {payments.length === 0 ? (
                <tr><td colSpan={7} className="px-6 py-4 text-slate-500 dark:text-slate-400">No payments yet.</td></tr>
              ) : payments.map((p) => (
                <tr key={p.id} className={`border-b border-slate-100 last:border-0 dark:border-slate-700 ${p.is_void ? 'opacity-60' : ''}`}>
                  <td className="px-6 py-2">{formatDate(p.payment_date)}</td>
                  <td className={`px-6 py-2 font-semibold ${p.is_void ? 'line-through' : ''}`}>{formatPeso(p.amount)}</td>
                  <td className="px-6 py-2">{METHOD_LABELS[p.payment_method] || p.payment_method}</td>
                  <td className="px-6 py-2">{p.reference_number || '—'}</td>
                  <td className="px-6 py-2"><ReceiptButton kind="loan" payment={p} /></td>
                  <td className="px-6 py-2">{p.recorded_by_username}</td>
                  <td className="px-6 py-2 text-right">
                    {p.is_void ? (
                      <span className="text-xs text-red-600" title={p.void_reason}>Voided by {p.voided_by_username}: {p.void_reason}</span>
                    ) : (
                      <button className="text-sm text-red-600 hover:underline" onClick={() => setModal({ type: 'voidPayment', item: p })}>Void</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="overflow-hidden rounded-2xl bg-white shadow dark:bg-slate-800">
        <h2 className="p-6 pb-3 font-semibold">Adjustments</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-y border-slate-200 text-xs uppercase text-slate-500 dark:border-slate-700 dark:text-slate-400">
              <tr><th className="px-6 py-2">When</th><th className="px-6 py-2">Effect</th><th className="px-6 py-2">Reason</th><th className="px-6 py-2">By</th><th className="px-6 py-2" /></tr>
            </thead>
            <tbody>
              {adjustments.length === 0 ? (
                <tr><td colSpan={5} className="px-6 py-4 text-slate-500 dark:text-slate-400">No adjustments.</td></tr>
              ) : adjustments.map((a) => (
                <tr key={a.id} className={`border-b border-slate-100 last:border-0 dark:border-slate-700 ${a.is_void ? 'opacity-60' : ''}`}>
                  <td className="px-6 py-2">{formatDateTime(a.created_at)}</td>
                  <td className={`px-6 py-2 font-semibold ${a.is_void ? 'line-through' : ''}`}>
                    {Number(a.amount) > 0 ? `Reduced by ${formatPeso(a.amount)}` : `Added ${formatPeso(Math.abs(Number(a.amount)))}`}
                  </td>
                  <td className="px-6 py-2">{a.reason}</td>
                  <td className="px-6 py-2">{a.adjusted_by_username}</td>
                  <td className="px-6 py-2 text-right">
                    {a.is_void ? (
                      <span className="text-xs text-red-600">Voided: {a.void_reason}</span>
                    ) : (
                      <button className="text-sm text-red-600 hover:underline" onClick={() => setModal({ type: 'voidAdjustment', item: a })}>Void</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="overflow-hidden rounded-2xl bg-white shadow dark:bg-slate-800">
        <h2 className="p-6 pb-3 font-semibold">Cash ledger entries</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-y border-slate-200 text-xs uppercase text-slate-500 dark:border-slate-700 dark:text-slate-400">
              <tr><th className="px-6 py-2">Date</th><th className="px-6 py-2">Type</th><th className="px-6 py-2">In / Out</th><th className="px-6 py-2">Amount</th><th className="px-6 py-2">Description</th><th className="px-6 py-2">By</th></tr>
            </thead>
            <tbody>
              {ledger.length === 0 ? (
                <tr><td colSpan={6} className="px-6 py-4 text-slate-500 dark:text-slate-400">No cash has moved for this loan.</td></tr>
              ) : ledger.map((l) => (
                <tr key={l.id} className="border-b border-slate-100 last:border-0 dark:border-slate-700">
                  <td className="px-6 py-2">{formatDate(l.transaction_date)}</td>
                  <td className="px-6 py-2">{LEDGER_LABELS[l.transaction_type] || l.transaction_type}{l.reverses_id && ' (reversal)'}</td>
                  <td className={`px-6 py-2 font-medium ${l.direction === 'in' ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600'}`}>{l.direction === 'in' ? 'In' : 'Out'}</td>
                  <td className="px-6 py-2">{formatPeso(l.amount)}</td>
                  <td className="px-6 py-2">{l.description}</td>
                  <td className="px-6 py-2">{l.recorded_by_username}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {modal?.type === 'release' && <ReleaseLoanModal loan={loan} onClose={() => setModal(null)} onSaved={done('Loan released. The cash ledger and instalment schedule were created.')} />}
      {modal?.type === 'pay' && <RecordLoanPaymentModal loan={loan} nextDue={schedule.nextDue} onClose={() => setModal(null)} onSaved={done('Payment recorded.')} />}
      {modal?.type === 'adjust' && <AdjustmentModal loan={loan} onClose={() => setModal(null)} onSaved={done('Adjustment saved.')} />}
      {modal?.type === 'voidPayment' && (
        <ReasonModal title="Void payment" confirmLabel="Void payment"
          message={<>Void the payment of <b>{formatPeso(modal.item.amount)}</b> from {formatDate(modal.item.payment_date)}? The record is kept and the cash ledger is reversed. To fix a wrong amount, void it and record it again.</>}
          onClose={() => setModal(null)}
          onSubmit={async (reason) => done('Payment voided.')(await voidLoanPayment(modal.item.id, reason))} />
      )}
      {modal?.type === 'voidAdjustment' && (
        <ReasonModal title="Void adjustment" confirmLabel="Void adjustment"
          message="The adjustment is kept for the record but no longer affects the balance."
          onClose={() => setModal(null)}
          onSubmit={async (reason) => done('Adjustment voided.')(await voidLoanAdjustment(modal.item.id, reason))} />
      )}
      {modal?.type === 'cancel' && (
        <ReasonModal title="Cancel loan" confirmLabel="Cancel loan"
          message={loan.release_date
            ? 'This loan was released but has no payments. Cancelling puts the money back in the cash ledger (a reversing entry). This cannot be undone.'
            : 'This pending loan will be cancelled. This cannot be undone.'}
          onClose={() => setModal(null)}
          onSubmit={async (reason) => done('Loan cancelled.')(await cancelLoan(loan.id, reason))} />
      )}
    </div>
  );
}
