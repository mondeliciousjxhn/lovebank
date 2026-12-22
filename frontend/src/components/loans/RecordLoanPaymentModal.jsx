import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import Modal from '../common/Modal.jsx';
import { recordLoanPayment } from '../../services/loanApi';
import { getErrorMessage } from '../../utils/errors';
import { formatPeso, fullName, todayManila, METHOD_LABELS, PAYMENT_METHODS } from '../../utils/format';
import { inputClass, primaryButton } from '../../utils/styles';

export default function RecordLoanPaymentModal({ loan, nextDue, onClose, onSaved }) {
  const [amount, setAmount] = useState(nextDue ? nextDue.amount : loan.balance);
  const [paymentDate, setPaymentDate] = useState(todayManila());
  const [method, setMethod] = useState('cash');
  const [reference, setReference] = useState('');
  const [remarks, setRemarks] = useState('');
  const [error, setError] = useState('');
  const [duplicate, setDuplicate] = useState(false);
  const [saving, setSaving] = useState(false);

  const save = async (confirmDuplicate) => {
    if (saving) return;
    setError('');
    setSaving(true);
    try {
      const detail = await recordLoanPayment(loan.id, {
        amount: String(amount).trim(),
        payment_date: paymentDate,
        payment_method: method,
        reference_number: reference,
        remarks,
        confirm_duplicate: confirmDuplicate || undefined,
      });
      onSaved(detail);
    } catch (err) {
      setDuplicate(err.response?.data?.code === 'DUPLICATE_PAYMENT');
      setError(getErrorMessage(err));
      setSaving(false);
    }
  };

  const label = 'mb-1 block text-sm font-medium';

  return (
    <Modal open title="Record loan payment" onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); save(false); }} className="space-y-3">
        {error && (
          <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-900/30 dark:text-red-300">
            <p>{error}</p>
            {duplicate && (
              <button type="button" onClick={() => save(true)} disabled={saving}
                className="mt-2 rounded-lg border border-red-300 px-3 py-1 text-xs font-semibold hover:bg-red-100 dark:border-red-700 dark:hover:bg-red-900/40">
                Record anyway
              </button>
            )}
          </div>
        )}
        <div className="rounded-xl bg-slate-50 p-3 text-sm dark:bg-slate-900">
          <p className="font-semibold">{fullName(loan)} <span className="font-mono text-xs font-normal">({loan.loan_reference})</span></p>
          <p className="mt-1">Balance <span className="font-semibold">{formatPeso(loan.balance)}</span>
            {nextDue && <> · Next due {formatPeso(nextDue.amount)}</>}</p>
        </div>
        <div>
          <label className={label} htmlFor="lp-amount">Amount received (₱)</label>
          <div className="flex gap-2">
            <input id="lp-amount" inputMode="decimal" className={inputClass} value={amount}
              onChange={(e) => setAmount(e.target.value)} required />
            <button type="button" onClick={() => setAmount(loan.balance)}
              className="whitespace-nowrap rounded-lg border border-slate-300 px-3 text-sm hover:bg-slate-100 dark:border-slate-600 dark:hover:bg-slate-700">
              Full balance
            </button>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className={label} htmlFor="lp-date">Payment date</label>
            <input id="lp-date" type="date" className={inputClass} value={paymentDate}
              min={loan.release_date || undefined} max={todayManila()} onChange={(e) => setPaymentDate(e.target.value)} required />
          </div>
          <div>
            <label className={label} htmlFor="lp-method">Payment method</label>
            <select id="lp-method" className={inputClass} value={method} onChange={(e) => setMethod(e.target.value)}>
              {PAYMENT_METHODS.map((value) => <option key={value} value={value}>{METHOD_LABELS[value]}</option>)}
            </select>
          </div>
        </div>
        <div>
          <label className={label} htmlFor="lp-ref">Reference number (optional)</label>
          <input id="lp-ref" className={inputClass} value={reference} maxLength={100} onChange={(e) => setReference(e.target.value)} />
        </div>
        <div>
          <label className={label} htmlFor="lp-remarks">Remarks (optional)</label>
          <input id="lp-remarks" className={inputClass} value={remarks} maxLength={500} onChange={(e) => setRemarks(e.target.value)} />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="rounded-lg px-4 py-2 text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-700">Cancel</button>
          <button type="submit" className={primaryButton} disabled={saving}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Save payment
          </button>
        </div>
      </form>
    </Modal>
  );
}
