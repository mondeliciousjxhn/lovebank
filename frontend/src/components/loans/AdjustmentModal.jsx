import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import Modal from '../common/Modal.jsx';
import { addLoanAdjustment } from '../../services/loanApi';
import { getErrorMessage } from '../../utils/errors';
import { formatPeso } from '../../utils/format';
import { inputClass, primaryButton } from '../../utils/styles';

// A reduction (waiver/discount) lowers the balance. An added charge raises it.
// Neither moves cash. Both need a reason and are written to the audit log.
export default function AdjustmentModal({ loan, onClose, onSaved }) {
  const [kind, setKind] = useState('reduce');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (saving) return;
    setError('');
    setSaving(true);
    try {
      const value = String(amount).trim();
      onSaved(await addLoanAdjustment(loan.id, kind === 'reduce' ? value : `-${value}`, reason.trim()));
    } catch (err) {
      setError(getErrorMessage(err));
      setSaving(false);
    }
  };

  const label = 'mb-1 block text-sm font-medium';
  return (
    <Modal open title="Loan adjustment" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-3">
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-900/30 dark:text-red-300">{error}</p>}
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Current balance: <span className="font-semibold">{formatPeso(loan.balance)}</span>. Adjustments do not move cash.
        </p>
        <fieldset className="space-y-1 text-sm">
          <label className="flex items-center gap-2">
            <input type="radio" name="adj-kind" checked={kind === 'reduce'} onChange={() => setKind('reduce')} />
            Reduce the balance (waiver or discount)
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" name="adj-kind" checked={kind === 'add'} onChange={() => setKind('add')} />
            Add to the balance (added to the last instalment)
          </label>
        </fieldset>
        <div>
          <label className={label} htmlFor="adj-amount">Amount (₱)</label>
          <input id="adj-amount" inputMode="decimal" className={inputClass} value={amount} required
            onChange={(e) => setAmount(e.target.value)} />
        </div>
        <div>
          <label className={label} htmlFor="adj-reason">Reason (required)</label>
          <input id="adj-reason" className={inputClass} value={reason} required minLength={3} maxLength={300}
            onChange={(e) => setReason(e.target.value)} />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="rounded-lg px-4 py-2 text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-700">Cancel</button>
          <button type="submit" className={primaryButton} disabled={saving}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Save adjustment
          </button>
        </div>
      </form>
    </Modal>
  );
}
