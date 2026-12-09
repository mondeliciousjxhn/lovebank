import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import Modal from './Modal.jsx';
import { getErrorMessage } from '../../utils/errors';
import { inputClass, primaryButton, dangerButton } from '../../utils/styles';

// A small dialog that asks for a reason, then calls onSubmit(reason).
// Used for voiding, cancelling and rejecting. Errors from the server stay inside the dialog.
export default function ReasonModal({
  title, message, label = 'Reason (required)', confirmLabel = 'Confirm', danger = true, onSubmit, onClose,
}) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (saving) return;
    setError('');
    setSaving(true);
    try {
      await onSubmit(reason.trim());
    } catch (err) {
      setError(getErrorMessage(err));
      setSaving(false);
    }
  };

  return (
    <Modal open title={title} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-3">
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-900/30 dark:text-red-300">{error}</p>}
        {message && <div className="text-sm text-slate-600 dark:text-slate-300">{message}</div>}
        <div>
          <label className="mb-1 block text-sm font-medium" htmlFor="reason-input">{label}</label>
          <input id="reason-input" className={inputClass} value={reason} maxLength={300} minLength={3} required
            onChange={(e) => setReason(e.target.value)} />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="rounded-lg px-4 py-2 text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-700">
            Cancel
          </button>
          <button type="submit" disabled={saving} className={danger ? dangerButton : primaryButton}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {confirmLabel}
          </button>
        </div>
      </form>
    </Modal>
  );
}
