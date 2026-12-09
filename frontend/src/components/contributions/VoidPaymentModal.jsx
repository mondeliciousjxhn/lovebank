import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import Modal from '../common/Modal.jsx';
import { voidPayment } from '../../services/contributionApi';
import { getErrorMessage } from '../../utils/errors';
import { formatPeso, formatDate } from '../../utils/format';
import { inputClass } from '../../utils/styles';

export default function VoidPaymentModal({ payment, onClose, onVoided }) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (saving) return;
    setError('');
    setSaving(true);
    try {
      onVoided(await voidPayment(payment.id, reason));
    } catch (err) {
      setError(getErrorMessage(err));
      setSaving(false);
    }
  };

  return (
    <Modal open title="Void payment" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-3">
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-900/30 dark:text-red-300">{error}</p>}
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Void the payment of <span className="font-semibold">{formatPeso(payment.amount)}</span> received on{' '}
          {formatDate(payment.payment_date)}? The record is kept for the audit trail and the cash ledger is reversed.
          To correct a wrong amount or date, void it and record the payment again.
        </p>
        <div>
          <label className="mb-1 block text-sm font-medium" htmlFor="void-reason">Reason (required)</label>
          <input id="void-reason" className={inputClass} value={reason} maxLength={300}
            onChange={(e) => setReason(e.target.value)} required minLength={3} />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="rounded-lg px-4 py-2 text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-700">
            Cancel
          </button>
          <button type="submit" disabled={saving}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Void payment
          </button>
        </div>
      </form>
    </Modal>
  );
}
