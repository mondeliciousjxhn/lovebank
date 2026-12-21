import { useCallback, useEffect, useState } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';
import { getContributionSettings, changeHeadValue, setModeratorHeadValuePermission, setDecemberMonth } from '../../services/settingsApi';
import { generateCutoffs } from '../../services/contributionApi';
import { getErrorMessage } from '../../utils/errors';
import { formatPeso, formatDateTime, MONTHS } from '../../utils/format';
import { inputClass, primaryButton } from '../../utils/styles';
import ConfirmDialog from '../../components/common/ConfirmDialog.jsx';
import { PageSkeleton } from '../../components/common/Skeleton.jsx';

const monthName = (m) => MONTHS[Number(m) - 1];
const SETTING_LABELS = {
  head_value: 'Value per Head',
  moderator_can_edit_head_value: 'Moderators may change value',
  december_month: 'Month for December',
};
const settingValue = (key, v) => (v == null ? '—' : key === 'december_month' ? monthName(v) : v);

export default function ContributionSettingsPage() {
  const [settings, setSettings] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [value, setValue] = useState('');
  const [reason, setReason] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [decMonth, setDecMonth] = useState('');
  const [decConfirm, setDecConfirm] = useState(false);
  const [decSaving, setDecSaving] = useState(false);
  const [decError, setDecError] = useState('');

  const load = useCallback(async () => {
    try {
      const data = await getContributionSettings();
      setSettings(data);
      setValue(data.headValue);
      setDecMonth(String(data.december.nextMonth));
      setLoadError('');
    } catch (err) {
      setLoadError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const submitValue = async () => {
    setSaving(true);
    setFormError('');
    try {
      const updated = await changeHeadValue(value.trim(), reason);
      setSettings(updated);
      setValue(updated.headValue);
      setReason('');
      setConfirmOpen(false);
      setNotice(`Value per Head is now ${formatPeso(updated.headValue)}. It applies to future cutoffs only.`);
    } catch (err) {
      setFormError(getErrorMessage(err));
      setConfirmOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const togglePermission = async () => {
    try {
      const updated = await setModeratorHeadValuePermission(!settings.moderatorCanEditHeadValue);
      setSettings(updated);
      setNotice(updated.moderatorCanEditHeadValue ? 'Moderators may now change the value per Head.' : 'Only Admins can change the value per Head.');
    } catch (err) {
      setNotice(getErrorMessage(err));
    }
  };

  const submitDecember = async () => {
    setDecSaving(true);
    setDecError('');
    try {
      const updated = await setDecemberMonth(Number(decMonth));
      setSettings(updated);
      setDecMonth(String(updated.december.nextMonth));
      setNotice(`December's cutoffs will be paid in ${monthName(updated.december.nextMonth)}, starting with the ${decCycle} cycle.`);
    } catch (err) {
      setDecError(getErrorMessage(err));
    } finally {
      setDecSaving(false);
      setDecConfirm(false);
    }
  };

  const syncCutoffs = async () => {
    setSyncing(true);
    try {
      const r = await generateCutoffs();
      setNotice(`Cutoff records checked. New cutoffs: ${r.periodsCreated}. New member records: ${r.contributionsCreated}. Statuses updated: ${r.statusesUpdated}.`);
    } catch (err) {
      setNotice(getErrorMessage(err));
    } finally {
      setSyncing(false);
    }
  };

  if (loading) return <PageSkeleton />;
  if (loadError) return <p className="text-red-600">{loadError}</p>;

  const { december } = settings;
  const decCycle = december.options.find((o) => String(o.month) === decMonth)?.fromCycle;
  const decName = monthName(decMonth);
  const decExplain = `December's 1st cutoff is due on 15 ${decName} with that month's 1st cutoff, and its 2nd at the end of ${decName}.`;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <h1 className="text-3xl">Contribution Settings</h1>

      {notice && (
        <div className="flex items-start justify-between gap-3 av-toast rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-900/30 dark:text-emerald-200">
          <span>{notice}</span>
          <button onClick={() => setNotice('')} aria-label="Dismiss" className="font-bold">×</button>
        </div>
      )}

      <section className="space-y-4 rounded-2xl av-glass p-6">
        <div>
          <p className="text-xs uppercase text-slate-500 dark:text-slate-400">Fixed contribution value per Head</p>
          <p className="mt-1 text-3xl font-bold">{formatPeso(settings.headValue)}</p>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Expected per cutoff = number of Heads × this value. Cutoffs are the 15th and the last day of each month.
          </p>
        </div>

        {settings.canEditHeadValue ? (
          <form
            onSubmit={(e) => { e.preventDefault(); setFormError(''); setConfirmOpen(true); }}
            className="space-y-3 border-t border-slate-200 pt-4 dark:border-slate-700"
          >
            {formError && <p className="text-sm text-red-600">{formError}</p>}
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-sm font-medium" htmlFor="hv-value">New value per Head (₱)</label>
                <input id="hv-value" inputMode="decimal" className={inputClass} value={value}
                  onChange={(e) => setValue(e.target.value)} required />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium" htmlFor="hv-reason">Reason (optional)</label>
                <input id="hv-reason" className={inputClass} value={reason} maxLength={300}
                  onChange={(e) => setReason(e.target.value)} />
              </div>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Changing the value never alters cutoff records that already exist. It applies to cutoffs created from now on.
            </p>
            <button type="submit" className={primaryButton}>Change value</button>
          </form>
        ) : (
          <p className="border-t border-slate-200 pt-4 text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
            Only an Admin can change the value per Head.
          </p>
        )}
      </section>

      <section className="space-y-4 rounded-2xl av-glass p-6" aria-labelledby="dec-title">
        <div>
          <h2 id="dec-title" className="text-xs uppercase text-slate-500 dark:text-slate-400">December contribution is paid in</h2>
          <p className="mt-1 text-3xl font-bold" data-testid="december-month">{monthName(december.month)}</p>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {december.cycleYear} cycle. Each of that month&apos;s two due dates also collects one December cutoff.
          </p>
          {december.nextMonth !== december.month && (
            <p className="mt-1 text-sm font-medium text-gold-700 dark:text-gold-300">
              Changes to {monthName(december.nextMonth)} from the {december.cycleYear + 1} cycle.
            </p>
          )}
        </div>
        {settings.canEditDecember ? (
          <form
            onSubmit={(e) => { e.preventDefault(); setDecError(''); setDecConfirm(true); }}
            className="space-y-3 border-t border-slate-200 pt-4 dark:border-slate-700"
          >
            {decError && <p role="alert" className="text-sm text-red-600 dark:text-red-300">{decError}</p>}
            <div className="sm:max-w-xs">
              <label className="mb-1 block text-sm font-medium" htmlFor="dec-month">Month</label>
              <select id="dec-month" className={inputClass} value={decMonth} onChange={(e) => setDecMonth(e.target.value)}>
                {december.options.map((o) => <option key={o.month} value={o.month}>{monthName(o.month)}</option>)}
              </select>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300" data-testid="december-explain">
              {decExplain} Starts with the <strong>{decCycle} cycle</strong>.
            </p>
            {decMonth === '1' && (
              <p className="text-sm text-gold-700 dark:text-gold-300">
                Members who register after 15 January will already be late for the 1st December cutoff.
              </p>
            )}
            <button type="submit" className={primaryButton} disabled={decMonth === String(december.nextMonth)}>Change month</button>
          </form>
        ) : (
          <p className="border-t border-slate-200 pt-4 text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
            Only an Admin can change this month.
          </p>
        )}
      </section>

      {settings.canChangePermission && (
        <section className="space-y-3 rounded-2xl av-glass p-6">
          <h2 className="font-semibold">Administration</h2>
          <label className="flex items-center gap-3 text-sm">
            <input type="checkbox" checked={settings.moderatorCanEditHeadValue} onChange={togglePermission} />
            Allow Moderators to change the value per Head
          </label>
          <div className="border-t border-slate-200 pt-3 dark:border-slate-700">
            <p className="mb-2 text-sm text-slate-500 dark:text-slate-400">
              Cutoff records are created automatically (when the server starts, every hour, and when pages are opened).
              Use this to run the check right now.
            </p>
            <button onClick={syncCutoffs} disabled={syncing}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-100 disabled:opacity-60 dark:border-slate-600 dark:hover:bg-slate-700">
              {syncing ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
              Check cutoff records now
            </button>
          </div>
        </section>
      )}

      <section className="overflow-hidden rounded-2xl av-glass">
        <h2 className="p-6 pb-3 font-semibold">Change history</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-y border-slate-200 text-xs uppercase text-slate-500 dark:border-slate-700 dark:text-slate-400">
              <tr>
                <th className="px-6 py-2">When</th>
                <th className="px-6 py-2">Setting</th>
                <th className="px-6 py-2">Change</th>
                <th className="px-6 py-2">By</th>
              </tr>
            </thead>
            <tbody>
              {settings.history.length === 0 ? (
                <tr><td colSpan={4} className="px-6 py-4 text-slate-500 dark:text-slate-400">No changes yet.</td></tr>
              ) : (
                settings.history.map((h) => (
                  <tr key={h.id} className="border-b border-slate-100 last:border-0 dark:border-slate-700">
                    <td className="px-6 py-2">{formatDateTime(h.created_at)}</td>
                    <td className="px-6 py-2">{SETTING_LABELS[h.setting_key]}</td>
                    <td className="px-6 py-2">{settingValue(h.setting_key, h.old_value)} → {settingValue(h.setting_key, h.new_value)}</td>
                    <td className="px-6 py-2">{h.changed_by_username || '—'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <ConfirmDialog
        open={confirmOpen}
        title="Change value per Head?"
        message={`The value per Head will change from ${formatPeso(settings.headValue)} to ${formatPeso(value || 0)}. Existing cutoff records keep their old amounts. Only future cutoffs use the new value.`}
        confirmLabel="Change value"
        loading={saving}
        onConfirm={submitValue}
        onCancel={() => setConfirmOpen(false)}
      />
      <ConfirmDialog
        open={decConfirm}
        title="Change the month for December?"
        message={`${decExplain} This starts with the ${decCycle} cycle. Payments already recorded stay as they are.`}
        confirmLabel="Change month"
        loading={decSaving}
        onConfirm={submitDecember}
        onCancel={() => setDecConfirm(false)}
      />
    </div>
  );
}
