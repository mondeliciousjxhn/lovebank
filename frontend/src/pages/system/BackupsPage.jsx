import { useEffect, useState } from 'react';
import { DatabaseBackup, Download, Loader2 } from 'lucide-react';
import { getLastBackup, downloadBackup } from '../../services/systemApi';
import { getErrorMessage } from '../../utils/errors';
import { formatDateTime } from '../../utils/format';
import { cardClass, inputClass, labelClass, primaryButton } from '../../utils/styles';
import Notice from '../../components/common/Notice.jsx';

// Backups (Admin only): downloads a full copy of the database as one ZIP file.
export default function BackupsPage() {
  const [last, setLast] = useState(undefined); // undefined = loading, null = none yet
  const [loadError, setLoadError] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');

  const load = () => getLastBackup()
    .then((d) => { setLast(d.last); setLoadError(''); })
    .catch((err) => setLoadError(getErrorMessage(err)));
  useEffect(() => { load(); }, []);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setFormError('');
    setNotice('');
    try {
      const name = await downloadBackup(password);
      setNotice(`${name} was downloaded. Keep a copy in a private place off this computer.`);
      await load();
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setPassword('');
      setBusy(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-5">
      <div>
        <h1 className="text-3xl">Backups</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">Save a full copy of all records to your computer. Nothing in the system changes.</p>
      </div>
      <Notice message={notice} onClose={() => setNotice('')} />

      <section className={`${cardClass} flex items-center gap-4`} aria-label="Last backup">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-900/40 dark:text-brand-200" aria-hidden="true">
          <DatabaseBackup className="h-5 w-5" strokeWidth={1.8} />
        </span>
        <div>
          <h2 className="font-semibold">Last backup from this page</h2>
          {loadError ? <p role="alert" className="text-sm text-red-600 dark:text-red-300">{loadError}</p> : (
            <p className="text-sm text-slate-600 dark:text-slate-300" data-testid="last-backup">
              {last === undefined && 'Loading…'}
              {last === null && 'None yet.'}
              {last && `${formatDateTime(last.created_at)} by ${last.username || 'a removed account'}`}
            </p>
          )}
        </div>
      </section>

      <form onSubmit={submit} className={`${cardClass} space-y-4`} aria-label="Download a backup">
        <p className="text-sm text-slate-600 dark:text-slate-300">
          The ZIP file holds every member&apos;s personal data, all money records and the scrambled passwords.
          <strong> Keep it private</strong>: do not email it or share it. Download one every week and before each update.
        </p>
        <div className="sm:max-w-xs">
          <label htmlFor="backup-password" className={labelClass}>Your password</label>
          <input id="backup-password" type="password" className={inputClass} value={password}
            onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
        </div>
        {formError && <p role="alert" className="text-sm text-red-600 dark:text-red-300">{formError}</p>}
        <button type="submit" className={primaryButton} disabled={!password || busy}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} {busy ? 'Making the backup…' : 'Download backup'}
        </button>
      </form>
    </div>
  );
}
