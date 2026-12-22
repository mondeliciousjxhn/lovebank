import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import Modal from '../common/Modal.jsx';
import { changeHeads } from '../../services/memberApi';
import { getErrorMessage } from '../../utils/errors';
import { formatPeso } from '../../utils/format';
import { inputClass, primaryButton } from '../../utils/styles';

export default function ChangeHeadsModal({ member, headValue, onClose, onSaved }) {
  const [heads, setHeads] = useState(String(member.number_of_heads));
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const parsed = Number(heads);
  const valid = Number.isInteger(parsed) && parsed >= 1 && parsed <= 100;
  const perCutoff = valid ? parsed * Number(headValue) : 0;

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    setSaving(true);
    try {
      const saved = await changeHeads(member.id, parsed, reason);
      onSaved(saved);
    } catch (err) {
      setError(getErrorMessage(err));
      setSaving(false);
    }
  };

  return (
    <Modal open title="Change number of Heads" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-3">
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-900/30 dark:text-red-300">{error}</p>}
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Currently {member.number_of_heads} {member.number_of_heads === 1 ? 'Head' : 'Heads'}. The new number applies to
          the whole cycle, from the 15 January cutoff. If a cutoff is already paid, more Heads can make it Partial until
          the difference is paid. Heads can be changed until 30 January.
        </p>
        <div>
          <label className="mb-1 block text-sm font-medium" htmlFor="h-heads">New number of Heads</label>
          <input id="h-heads" type="number" min="1" max="100" step="1" className={inputClass}
            value={heads} onChange={(e) => setHeads(e.target.value)} required />
          {valid && (
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {parsed} × {formatPeso(headValue)} = {formatPeso(perCutoff)} per cutoff ({formatPeso(perCutoff * 2)} monthly)
            </p>
          )}
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium" htmlFor="h-reason">Reason (optional)</label>
          <input id="h-reason" className={inputClass} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="rounded-lg px-4 py-2 text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-700">
            Cancel
          </button>
          <button type="submit" className={primaryButton} disabled={saving || !valid}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Save Heads
          </button>
        </div>
      </form>
    </Modal>
  );
}
