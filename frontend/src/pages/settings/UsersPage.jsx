import { useCallback, useEffect, useState } from 'react';
import { UserPlus, Loader2, KeyRound, UserX, UserCheck } from 'lucide-react';
import { listUsers, createUser, resetUserPassword, deactivateUser, activateUser } from '../../services/userApi';
import useAuth from '../../hooks/useAuth';
import Modal from '../../components/common/Modal.jsx';
import ConfirmDialog from '../../components/common/ConfirmDialog.jsx';
import Notice from '../../components/common/Notice.jsx';
import { getErrorMessage } from '../../utils/errors';
import { inputClass, primaryButton } from '../../utils/styles';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import { SkeletonLines } from '../../components/common/Skeleton.jsx';

const formatDateTime = (value) =>
  value ? new Date(value).toLocaleString('en-PH', { timeZone: 'Asia/Manila' }) : 'Never';

export default function UsersPage() {
  const { user: me } = useAuth();
  const [resetFor, setResetFor] = useState(null);
  const [statusFor, setStatusFor] = useState(null);
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState('');
  const [notice, setNotice] = useState('');
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('moderator');
  const [formError, setFormError] = useState('');
  const [success, setSuccess] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadUsers = useCallback(async () => {
    try {
      setUsers(await listUsers());
      setLoadError('');
    } catch (err) {
      setLoadError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setFormError('');
    setSuccess('');
    setSubmitting(true);
    try {
      const created = await createUser({ username, password, role });
      setSuccess(`Account "${created.username}" created. They must change the password at first login.`);
      setUsername('');
      setPassword('');
      await loadUsers();
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const closeDialogs = () => { setResetFor(null); setStatusFor(null); setDialogError(''); };
  const runAction = async (action) => {
    setBusy(true);
    setDialogError('');
    try {
      const result = await action();
      closeDialogs();
      setNotice(result.message);
      await loadUsers();
    } catch (err) {
      setDialogError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  // Staff accounts only, and never your own (use "Change password" for that).
  const canManage = (u) => u.role !== 'member' && String(u.id) !== String(me.id);

  return (
    <div className="space-y-6">
      <h1 className="text-3xl">User Accounts</h1>
      <Notice message={notice} onClose={() => setNotice('')} />

      <form
        onSubmit={handleSubmit}
        className="grid gap-4 rounded-2xl bg-white p-6 shadow dark:bg-slate-800 sm:grid-cols-2 lg:grid-cols-4"
      >
        <div>
          <label className="mb-1 block text-sm font-medium" htmlFor="new-username">Username</label>
          <input id="new-username" className={inputClass} value={username}
            onChange={(e) => setUsername(e.target.value)} required />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium" htmlFor="new-password">Temporary password</label>
          <input id="new-password" type="text" className={inputClass} value={password}
            onChange={(e) => setPassword(e.target.value)} required />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium" htmlFor="new-role">Role</label>
          <select id="new-role" className={inputClass} value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="moderator">Moderator</option>
            <option value="admin">Admin</option>
          </select>
        </div>
        <div className="flex items-end">
          <button type="submit" className={`${primaryButton} w-full`} disabled={submitting}>
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
            Create account
          </button>
        </div>
        {formError && (
          <p className="text-sm text-red-600 sm:col-span-2 lg:col-span-4">{formError}</p>
        )}
        {success && (
          <p className="text-sm font-medium text-emerald-700 sm:col-span-2 lg:col-span-4 dark:text-emerald-300">{success}</p>
        )}
      </form>

      <div className="overflow-x-auto rounded-2xl bg-white shadow dark:bg-slate-800">
        {loading ? (
          <div className="p-6"><SkeletonLines /></div>
        ) : loadError ? (
          <p role="alert" className="p-6 text-sm text-red-700 dark:text-red-300">{loadError}</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500 dark:border-slate-700 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3">Username</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Last login</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id} className="border-b border-slate-100 last:border-0 dark:border-slate-700">
                  <td className="px-4 py-3 font-medium">{u.username}</td>
                  <td className="px-4 py-3 capitalize">{u.role}</td>
                  <td className="px-4 py-3"><StatusBadge status={u.status} /></td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{formatDateTime(u.last_login_at)}</td>
                  <td className="px-4 py-3">
                    {canManage(u) ? (
                      <div className="flex justify-end gap-1">
                        <button type="button" className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-700"
                          onClick={() => setResetFor(u)} aria-label={`Reset password for ${u.username}`}>
                          <KeyRound className="h-4 w-4" /> Reset password
                        </button>
                        {u.status === 'active' ? (
                          <button type="button" className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-900/30"
                            onClick={() => setStatusFor(u)} aria-label={`Deactivate ${u.username}`}>
                            <UserX className="h-4 w-4" /> Deactivate
                          </button>
                        ) : (
                          <button type="button" className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-900/30"
                            onClick={() => setStatusFor(u)} aria-label={`Reactivate ${u.username}`}>
                            <UserCheck className="h-4 w-4" /> Reactivate
                          </button>
                        )}
                      </div>
                    ) : (
                      <p className="text-right text-xs text-slate-400">
                        {u.role === 'member' ? 'Manage on the member page' : 'You'}
                      </p>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {resetFor && (
        <ResetPasswordDialog user={resetFor} busy={busy} error={dialogError} onCancel={closeDialogs}
          onSubmit={(password) => runAction(() => resetUserPassword(resetFor.id, password))} />
      )}
      <ConfirmDialog
        open={!!statusFor}
        title={statusFor?.status === 'active' ? 'Deactivate account?' : 'Reactivate account?'}
        message={statusFor?.status === 'active'
          ? `${statusFor?.username} will be signed out everywhere and can't log in until reactivated. Their records stay.`
          : `${statusFor?.username} will be able to log in again.`}
        confirmLabel={statusFor?.status === 'active' ? 'Deactivate' : 'Reactivate'}
        danger={statusFor?.status === 'active'}
        loading={busy}
        error={dialogError}
        onCancel={closeDialogs}
        onConfirm={() => runAction(() => (statusFor.status === 'active' ? deactivateUser(statusFor.id) : activateUser(statusFor.id)))}
      />
    </div>
  );
}

function ResetPasswordDialog({ user, busy, error, onSubmit, onCancel }) {
  const [password, setPassword] = useState('');
  return (
    <Modal open title={`Reset password for ${user.username}`} onClose={onCancel}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); onSubmit(password); }}>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Set a temporary password and give it to them in person. They will be signed out everywhere and must choose a new password at next login.
        </p>
        <div>
          <label className="mb-1 block text-sm font-medium" htmlFor="temp-password">Temporary password</label>
          <input id="temp-password" type="text" className={inputClass} value={password} autoComplete="off"
            onChange={(e) => setPassword(e.target.value)} required minLength={8} />
          <p className="mt-1 text-xs text-slate-500">At least 8 characters, with a letter and a number.</p>
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onCancel} className="rounded-lg px-4 py-2 text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-700">Cancel</button>
          <button type="submit" className={primaryButton} disabled={busy}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} Set temporary password
          </button>
        </div>
      </form>
    </Modal>
  );
}
