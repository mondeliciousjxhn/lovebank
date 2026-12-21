import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Loader2, RotateCcw } from 'lucide-react';
import { getFreshStartPreview, runFreshStart } from '../../services/systemApi';
import { getErrorMessage } from '../../utils/errors';
import { cardClass, dangerButton, inputClass, labelClass } from '../../utils/styles';
import Notice from '../../components/common/Notice.jsx';
import { SkeletonLines } from '../../components/common/Skeleton.jsx';

// Fresh Start (Admin only): deletes all money records, keeps logins, members and settings.
export default function FreshStartPage() {
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState('');
  const [phrase, setPhrase] = useState('');
  const [password, setPassword] = useState('');
  const [clearAuditLogs, setClearAuditLogs] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');

  const load = () => getFreshStartPreview().then(setPreview).catch((err) => setError(getErrorMessage(err)));
  useEffect(() => { load(); }, []);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setFormError('');
    try {
      const r = await runFreshStart({ phrase, password, clearAuditLogs });
      setNotice(r.message);
      setPhrase('');
      setPassword('');
      setClearAuditLogs(false);
      await load();
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setBusy(false);
      setPassword('');
    }
  };

  if (error) return <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800 dark:bg-red-900/25 dark:text-red-200">{error}</p>;
  if (!preview) return <SkeletonLines />;

  const total = preview.deletes.reduce((s, d) => s + d.count, 0);
  const ready = phrase === preview.phrase && password.length > 0;

  return (
    <div className="max-w-3xl space-y-5">
      <div>
        <h1 className="text-3xl">Fresh Start</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">Start the records from scratch. Logins, members and settings are kept.</p>
      </div>
      <Notice message={notice} onClose={() => setNotice('')} />

      <div role="alert" className="flex gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-900/25 dark:text-red-200">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
        <div>
          <p className="font-semibold">This permanently deletes data. It cannot be undone in the app.</p>
          <p className="mt-1">Download a backup first on the <Link to="/settings/backups" className="font-semibold underline">Backups</Link> page. Only a backup can bring the data back.</p>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <section className={cardClass} aria-label="Will be deleted">
          <h2 className="font-semibold">Will be deleted ({total.toLocaleString('en-PH')} records)</h2>
          <ul className="mt-2 divide-y divide-slate-100 text-sm dark:divide-slate-700" data-testid="fresh-deletes">
            {preview.deletes.map((d) => (
              <li key={d.table} className="flex justify-between py-1.5">
                <span className="text-slate-600 dark:text-slate-300">{d.label}</span>
                <span className="font-medium tabular-nums">{d.count.toLocaleString('en-PH')}</span>
              </li>
            ))}
          </ul>
        </section>
        <section className={cardClass} aria-label="Will be kept">
          <h2 className="font-semibold">Will be kept</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-600 dark:text-slate-300">
            <li>All {preview.keeps.users} login(s): Admins, Moderators and members (same usernames and passwords)</li>
            <li>All {preview.keeps.members} member(s), with their heads</li>
            <li>All settings (head value, loan settings, approval switch, cycle start)</li>
            <li>Receipt, voucher and loan numbering: new numbers continue after the last one</li>
            <li>Audit logs ({preview.audit_logs.toLocaleString('en-PH')}), unless you tick the box below</li>
          </ul>
          <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
            Contribution records are created again automatically from each member&apos;s start date (not before the first cycle).
          </p>
        </section>
      </div>

      <form onSubmit={submit} className={`${cardClass} space-y-4`} aria-label="Fresh Start confirmation">
        <div>
          <label htmlFor="fs-phrase" className={labelClass}>Type <span className="font-mono font-semibold">{preview.phrase}</span> to confirm</label>
          <input id="fs-phrase" className={inputClass} value={phrase} onChange={(e) => setPhrase(e.target.value)} autoComplete="off" />
        </div>
        <div>
          <label htmlFor="fs-password" className={labelClass}>Your password</label>
          <input id="fs-password" type="password" className={inputClass} value={password}
            onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
        </div>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1" checked={clearAuditLogs} onChange={(e) => setClearAuditLogs(e.target.checked)} />
          <span>Also clear the audit logs. The Fresh Start itself is always recorded (who and when).</span>
        </label>
        {formError && <p role="alert" className="text-sm text-red-600">{formError}</p>}
        <button type="submit" className={dangerButton} disabled={!ready || busy}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />} Delete all records and start fresh
        </button>
      </form>
    </div>
  );
}
