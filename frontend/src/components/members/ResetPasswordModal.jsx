import { useState } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';
import Modal from '../common/Modal.jsx';
import { resetMemberPassword } from '../../services/memberApi';
import { getErrorMessage } from '../../utils/errors';
import { generateTempPassword } from '../../utils/password';
import { inputClass, primaryButton } from '../../utils/styles';

export default function ResetPasswordModal({ member, onClose, onDone }) {
  const [password, setPassword] = useState(generateTempPassword());
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [doneWith, setDoneWith] = useState('');

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    setSaving(true);
    try {
      await resetMemberPassword(member.id, password);
      setDoneWith(password);
      onDone();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  if (doneWith) {
    return (
      <Modal open title="Password reset" onClose={onClose}>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Give this temporary password to {member.first_name}. It will not be shown again, and they must change it
          when they log in.
        </p>
        <p className="mt-3 select-all rounded-lg bg-slate-100 px-3 py-2 text-center font-mono text-lg dark:bg-slate-900">
          {doneWith}
        </p>
        <div className="mt-6 flex justify-end">
          <button onClick={onClose} className={primaryButton}>Close</button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal open title="Reset password" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-3">
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-900/30 dark:text-red-300">{error}</p>}
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Set a temporary password for <span className="font-semibold">{member.username}</span>. They will be asked to
          choose a new one at next login.
        </p>
        <div>
          <label className="mb-1 block text-sm font-medium" htmlFor="r-password">Temporary password</label>
          <div className="flex gap-2">
            <input id="r-password" className={inputClass} value={password} onChange={(e) => setPassword(e.target.value)} required />
            <button type="button" onClick={() => setPassword(generateTempPassword())}
              className="rounded-lg border border-slate-300 px-3 hover:bg-slate-100 dark:border-slate-600 dark:hover:bg-slate-700"
              aria-label="Generate a password" title="Generate a password">
              <RefreshCw className="h-4 w-4" />
            </button>
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="rounded-lg px-4 py-2 text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-700">
            Cancel
          </button>
          <button type="submit" className={primaryButton} disabled={saving}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Reset password
          </button>
        </div>
      </form>
    </Modal>
  );
}
