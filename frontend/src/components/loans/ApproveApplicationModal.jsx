import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import Modal from '../common/Modal.jsx';
import { approveApplication } from '../../services/loanApi';
import { getLoanSettings } from '../../services/settingsApi';
import { getErrorMessage } from '../../utils/errors';
import { formatPeso, fullName, todayManila } from '../../utils/format';
import { inputClass, primaryButton } from '../../utils/styles';
import QuotePreview from './QuotePreview.jsx';

// Approving creates a Pending loan (released at once if "Release now" is ticked).
export default function ApproveApplicationModal({ application, onClose, onSaved }) {
  const [form, setForm] = useState({
    principal: application.requested_amount,
    term_months: String(application.term_months),
    interest_method: 'flat',
    interest_rate: '',
    note: '',
  });
  const [releaseNow, setReleaseNow] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getLoanSettings()
      .then((s) => setForm((f) => ({ ...f, interest_method: s.defaultInterestMethod, interest_rate: s.defaultInterestRate })))
      .catch(() => {});
  }, []);

  const set = (name) => (e) => setForm((f) => ({ ...f, [name]: e.target.value }));

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (saving) return;
    setError('');
    setSaving(true);
    try {
      const result = await approveApplication(application.id, {
        principal: String(form.principal).trim(),
        term_months: Number(form.term_months),
        interest_method: form.interest_method,
        interest_rate: form.interest_method === 'none' ? '0' : form.interest_rate,
        note: form.note,
        release_now: releaseNow,
      });
      onSaved(result);
    } catch (err) {
      setError(getErrorMessage(err));
      setSaving(false);
    }
  };

  const label = 'mb-1 block text-sm font-medium';
  return (
    <Modal open title="Approve loan application" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-3">
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-900/30 dark:text-red-300">{error}</p>}
        <div className="rounded-xl bg-slate-50 p-3 text-sm dark:bg-slate-900">
          <p className="font-semibold">{fullName(application)} <span className="font-mono text-xs font-normal">({application.member_number})</span></p>
          <p>Asked for {formatPeso(application.requested_amount)} over {application.term_months} months</p>
          <p className="text-slate-500 dark:text-slate-400">Purpose: {application.purpose}</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className={label} htmlFor="ap-amount">Approved amount (₱)</label>
            <input id="ap-amount" inputMode="decimal" className={inputClass} value={form.principal} onChange={set('principal')} required />
          </div>
          <div>
            <label className={label} htmlFor="ap-term">Term (months)</label>
            <input id="ap-term" type="number" min={1} max={60} className={inputClass} value={form.term_months} onChange={set('term_months')} required />
          </div>
          <div>
            <label className={label} htmlFor="ap-method">Interest</label>
            <select id="ap-method" className={inputClass} value={form.interest_method} onChange={set('interest_method')}>
              <option value="flat">Flat, per month</option>
              <option value="none">No interest</option>
            </select>
          </div>
          {form.interest_method === 'flat' && (
            <div>
              <label className={label} htmlFor="ap-rate">Rate (% per month)</label>
              <input id="ap-rate" inputMode="decimal" className={inputClass} value={form.interest_rate} onChange={set('interest_rate')} required />
            </div>
          )}
        </div>
        <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-900">
          <QuotePreview principal={form.principal} termMonths={form.term_months} interestMethod={form.interest_method}
            interestRate={form.interest_method === 'none' ? '0' : form.interest_rate} startDate={todayManila()} showSchedule={false} />
        </div>
        <div>
          <label className={label} htmlFor="ap-note">Note to the member (optional)</label>
          <input id="ap-note" className={inputClass} value={form.note} maxLength={300} onChange={set('note')} />
        </div>
        <label className="flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" checked={releaseNow} onChange={(e) => setReleaseNow(e.target.checked)} />
          Release now (cash must cover the amount)
        </label>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="rounded-lg px-4 py-2 text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-700">Cancel</button>
          <button type="submit" className={primaryButton} disabled={saving}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Approve
          </button>
        </div>
      </form>
    </Modal>
  );
}
