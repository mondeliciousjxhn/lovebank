import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import Modal from '../common/Modal.jsx';
import { releaseLoan } from '../../services/loanApi';
import { getCashSummary } from '../../services/cashApi';
import { getErrorMessage } from '../../utils/errors';
import { formatPeso, todayManila } from '../../utils/format';
import { inputClass, primaryButton } from '../../utils/styles';

export default function ReleaseLoanModal({ loan, onClose, onSaved }) {
  const [releaseDate, setReleaseDate] = useState(todayManila());
  const [cash, setCash] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getCashSummary().then((s) => setCash(s.balance)).catch(() => setCash(null));
  }, []);

  const notEnough = cash !== null && Number(loan.principal_amount) > Number(cash);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (saving) return;
    setError('');
    setSaving(true);
    try {
      onSaved(await releaseLoan(loan.id, releaseDate));
    } catch (err) {
      setError(getErrorMessage(err));
      setSaving(false);
    }
  };

  return (
    <Modal open title="Release loan" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-3">
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-900/30 dark:text-red-300">{error}</p>}
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Release <span className="font-semibold">{formatPeso(loan.principal_amount)}</span> to the member.
          The cash ledger records the money going out, and the monthly instalments are counted from the release date.
        </p>
        <p className={`text-sm ${notEnough ? 'text-red-600' : 'text-slate-500 dark:text-slate-400'}`}>
          Cash balance: {cash === null ? '…' : formatPeso(cash)}{notEnough && ' — not enough for this loan.'}
        </p>
        <div>
          <label className="mb-1 block text-sm font-medium" htmlFor="rel-date">Release date</label>
          <input id="rel-date" type="date" className={inputClass} value={releaseDate}
            min={loan.loan_date} max={todayManila()} onChange={(e) => setReleaseDate(e.target.value)} required />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="rounded-lg px-4 py-2 text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-700">Cancel</button>
          <button type="submit" className={primaryButton} disabled={saving}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Release loan
          </button>
        </div>
      </form>
    </Modal>
  );
}
