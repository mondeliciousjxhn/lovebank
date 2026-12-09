import { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { getLoanSettings, updateLoanSettings } from '../../services/settingsApi';
import { getErrorMessage } from '../../utils/errors';
import { formatDateTime, interestLabel } from '../../utils/format';
import { inputClass, primaryButton } from '../../utils/styles';
import Notice from '../../components/common/Notice.jsx';
import { PageSkeleton } from '../../components/common/Skeleton.jsx';

const KEY_LABELS = {
  default_interest_rate: 'Default rate (% per month)',
  default_interest_method: 'Default interest method',
  max_active_loans_per_member: 'Most unpaid loans per member',
  loan_approval_required: 'Approval before release',
};
const historyValue = (key, value) => {
  if (value === null || value === undefined) return '—';
  if (key === 'loan_approval_required') return value === 'true' ? 'On' : 'Off';
  return value;
};

export default function LoanSettingsPage() {
  const [settings, setSettings] = useState(null);
  const [form, setForm] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);

  const apply = (s) => {
    setSettings(s);
    setForm({
      default_interest_rate: s.defaultInterestRate,
      default_interest_method: s.defaultInterestMethod,
      max_active_loans_per_member: String(s.maxActiveLoansPerMember),
      loan_approval_required: !!s.loanApprovalRequired,
      reason: '',
    });
  };

  const load = useCallback(async () => {
    try {
      apply(await getLoanSettings());
    } catch (err) {
      setLoadError(getErrorMessage(err));
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const set = (name) => (e) => setForm((f) => ({ ...f, [name]: e.target.value }));

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      apply(await updateLoanSettings({
        default_interest_rate: form.default_interest_rate.trim(),
        default_interest_method: form.default_interest_method,
        max_active_loans_per_member: Number(form.max_active_loans_per_member),
        loan_approval_required: form.loan_approval_required,
        reason: form.reason,
      }));
      setNotice('Loan settings saved. They apply to new loans only.');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  if (loadError) return <p className="text-red-600">{loadError}</p>;
  if (!settings) return <PageSkeleton />;

  const label = 'mb-1 block text-sm font-medium';
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <h1 className="text-3xl">Loan Settings</h1>
      <Notice message={notice} onClose={() => setNotice('')} />

      <section className="space-y-4 rounded-2xl bg-white p-6 shadow dark:bg-slate-800">
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <p className="text-xs uppercase text-slate-500 dark:text-slate-400">Default interest</p>
            <p className="mt-1 text-2xl font-bold">{interestLabel(settings.defaultInterestMethod, settings.defaultInterestRate)}</p>
          </div>
          <div>
            <p className="text-xs uppercase text-slate-500 dark:text-slate-400">Unpaid loans allowed per member</p>
            <p className="mt-1 text-2xl font-bold">{settings.maxActiveLoansPerMember}</p>
          </div>
          <div>
            <p className="text-xs uppercase text-slate-500 dark:text-slate-400">Approval before release</p>
            <p className="mt-1 text-2xl font-bold" data-testid="approval-state">{settings.loanApprovalRequired ? 'On' : 'Off'}</p>
          </div>
        </div>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Interest = loan amount × rate × number of months. Example: ₱10,000 at 3% for 6 months = ₱1,800.
          Each loan keeps the rate it was given; changes apply to new loans only.
        </p>

        {settings.canEdit ? (
          <form onSubmit={handleSubmit} className="space-y-3 border-t border-slate-200 pt-4 dark:border-slate-700">
            {error && <p className="text-sm text-red-600">{error}</p>}
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className={label} htmlFor="ls-method">Default method</label>
                <select id="ls-method" className={inputClass} value={form.default_interest_method} onChange={set('default_interest_method')}>
                  <option value="flat">Flat, per month</option>
                  <option value="none">No interest</option>
                </select>
              </div>
              <div>
                <label className={label} htmlFor="ls-rate">Default rate (% per month)</label>
                <input id="ls-rate" inputMode="decimal" className={inputClass} value={form.default_interest_rate} onChange={set('default_interest_rate')} required />
              </div>
              <div>
                <label className={label} htmlFor="ls-max">Unpaid loans per member</label>
                <input id="ls-max" type="number" min={1} max={20} className={inputClass} value={form.max_active_loans_per_member} onChange={set('max_active_loans_per_member')} required />
              </div>
            </div>
            <label className="flex items-start gap-3 rounded-xl border border-slate-200 p-3 text-sm dark:border-slate-700" htmlFor="ls-approval">
              <input id="ls-approval" type="checkbox" className="mt-0.5 h-4 w-4 accent-brand-700"
                checked={form.loan_approval_required}
                onChange={(e) => setForm((f) => ({ ...f, loan_approval_required: e.target.checked }))} />
              <span>
                <span className="font-medium">Loans need approval before release</span>
                <span className="block text-slate-500 dark:text-slate-400">
                  A new loan waits as Pending until an Admin or Moderator approves it on the Loan Approvals page.
                  Approving a member's application counts as the approval.
                </span>
              </span>
            </label>
            <div>
              <label className={label} htmlFor="ls-reason">Reason (optional)</label>
              <input id="ls-reason" className={inputClass} value={form.reason} maxLength={300} onChange={set('reason')} />
            </div>
            <button type="submit" className={primaryButton} disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />} Save settings
            </button>
          </form>
        ) : (
          <p className="border-t border-slate-200 pt-4 text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">Only an Admin can change the loan settings.</p>
        )}
      </section>

      <section className="overflow-hidden rounded-2xl bg-white shadow dark:bg-slate-800">
        <h2 className="p-6 pb-3 font-semibold">Change history</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-y border-slate-200 text-xs uppercase text-slate-500 dark:border-slate-700 dark:text-slate-400">
              <tr><th className="px-6 py-2">When</th><th className="px-6 py-2">Setting</th><th className="px-6 py-2">Change</th><th className="px-6 py-2">By</th></tr>
            </thead>
            <tbody>
              {settings.history.length === 0 ? (
                <tr><td colSpan={4} className="px-6 py-4 text-slate-500 dark:text-slate-400">No changes yet.</td></tr>
              ) : settings.history.map((h) => (
                <tr key={h.id} className="border-b border-slate-100 last:border-0 dark:border-slate-700">
                  <td className="px-6 py-2">{formatDateTime(h.created_at)}</td>
                  <td className="px-6 py-2">{KEY_LABELS[h.setting_key] || h.setting_key}</td>
                  <td className="px-6 py-2">{historyValue(h.setting_key, h.old_value)} → {historyValue(h.setting_key, h.new_value)}</td>
                  <td className="px-6 py-2">{h.changed_by_username || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
