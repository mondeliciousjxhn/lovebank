import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import Modal from '../common/Modal.jsx';
import { markNoContribution } from '../../services/contributionApi';
import { getErrorMessage } from '../../utils/errors';
import { fullName, periodLabel } from '../../utils/format';
import { inputClass, primaryButton } from '../../utils/styles';

export default function MarkNoContributionModal({ contribution, onClose, onSaved }) {
  const [remarks, setRemarks] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (saving) return;
    setError('');
    setSaving(true);
    try {
      onSaved(await markNoContribution(contribution.id, remarks));
    } catch (err) {
      setError(getErrorMessage(err));
      setSaving(false);
    }
  };

  return (
    <Modal open title="Mark as No Contribution" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-3">
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-900/30 dark:text-red-300">{error}</p>}
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Mark {fullName(contribution)} as having made no contribution for {periodLabel(contribution)}? If they pay
          later, simply record the payment and the status updates by itself.
        </p>
        <div>
          <label className="mb-1 block text-sm font-medium" htmlFor="mark-remarks">Remarks (optional)</label>
          <input id="mark-remarks" className={inputClass} value={remarks} maxLength={500}
            onChange={(e) => setRemarks(e.target.value)} />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="rounded-lg px-4 py-2 text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-700">
            Cancel
          </button>
          <button type="submit" className={primaryButton} disabled={saving}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Mark No Contribution
          </button>
        </div>
      </form>
    </Modal>
  );
}
