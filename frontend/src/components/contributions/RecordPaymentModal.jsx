import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import Modal from '../common/Modal.jsx';
import { recordPayment } from '../../services/contributionApi';
import { getErrorMessage } from '../../utils/errors';
import { formatPeso, formatDate, fullName, periodLabel, todayManila, METHOD_LABELS } from '../../utils/format';
import { inputClass, primaryButton } from '../../utils/styles';

export default function RecordPaymentModal({ contribution, onClose, onSaved }) {
  const [amount, setAmount] = useState(contribution.balance);
  const [paymentDate, setPaymentDate] = useState(todayManila());
  const [method, setMethod] = useState('cash');
  const [reference, setReference] = useState('');
  const [remarks, setRemarks] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const isLate = paymentDate > (contribution.due_date || contribution.cutoff_date);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (saving) return; // protects against double clicks
    setError('');
    setSaving(true);
    try {
      const detail = await recordPayment(contribution.id, {
        amount: String(amount).trim(),
        payment_date: paymentDate,
        payment_method: method,
        reference_number: reference,
        remarks,
      });
      onSaved(detail);
    } catch (err) {
      setError(getErrorMessage(err));
      setSaving(false);
    }
  };

  const label = 'mb-1 block text-sm font-medium';

  return (
    <Modal open title="Record payment" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-3">
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-900/30 dark:text-red-300">{error}</p>}

        <div className="rounded-xl bg-slate-50 p-3 text-sm dark:bg-slate-900">
          <p className="font-semibold">{fullName(contribution)} <span className="font-mono text-xs font-normal">({contribution.member_number})</span></p>
          <p className="text-slate-500 dark:text-slate-400">Cutoff: {periodLabel(contribution)}</p>
          <p className="mt-1">
            Expected {formatPeso(contribution.expected_amount)} · Paid {formatPeso(contribution.actual_amount)} ·{' '}
            <span className="font-semibold">Remaining {formatPeso(contribution.balance)}</span>
          </p>
        </div>

        <div>
          <label className={label} htmlFor="pay-amount">Amount received (₱)</label>
          <div className="flex gap-2">
            <input id="pay-amount" inputMode="decimal" className={inputClass} value={amount}
              onChange={(e) => setAmount(e.target.value)} required />
            <button type="button" onClick={() => setAmount(contribution.balance)}
              className="whitespace-nowrap rounded-lg border border-slate-300 px-3 text-sm hover:bg-slate-100 dark:border-slate-600 dark:hover:bg-slate-700">
              Full balance
            </button>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className={label} htmlFor="pay-date">Actual payment date</label>
            <input id="pay-date" type="date" className={inputClass} value={paymentDate}
              max={todayManila()} onChange={(e) => setPaymentDate(e.target.value)} required />
          </div>
          <div>
            <label className={label} htmlFor="pay-method">Payment method</label>
            <select id="pay-method" className={inputClass} value={method} onChange={(e) => setMethod(e.target.value)}>
              {Object.entries(METHOD_LABELS).filter(([value]) => value !== 'payout_deduction').map(([value, text]) => (
                <option key={value} value={value}>{text}</option>
              ))}
            </select>
          </div>
        </div>

        {isLate && (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-900/30 dark:text-amber-200">
            Late payment (due {formatDate(contribution.due_date || contribution.cutoff_date)}): it will be credited to the original cutoff ({formatDate(contribution.cutoff_date)}).
            The cutoff date does not change.
          </p>
        )}

        <div>
          <label className={label} htmlFor="pay-ref">Reference number (optional)</label>
          <input id="pay-ref" className={inputClass} value={reference} maxLength={100}
            onChange={(e) => setReference(e.target.value)} />
        </div>
        <div>
          <label className={label} htmlFor="pay-remarks">Remarks (optional)</label>
          <input id="pay-remarks" className={inputClass} value={remarks} maxLength={500}
            onChange={(e) => setRemarks(e.target.value)} />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="rounded-lg px-4 py-2 text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-700">
            Cancel
          </button>
          <button type="submit" className={primaryButton} disabled={saving}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Save payment
          </button>
        </div>
      </form>
    </Modal>
  );
}
