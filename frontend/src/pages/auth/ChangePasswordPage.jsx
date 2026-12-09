import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CircleAlert, Loader2, ShieldCheck } from 'lucide-react';
import AuthShell from '../../components/brand/AuthShell.jsx';
import useAuth from '../../hooks/useAuth';
import { changePasswordRequest } from '../../services/authApi';
import { getErrorMessage } from '../../utils/errors';
import { inputClass, labelClass, primaryButton } from '../../utils/styles';

export default function ChangePasswordPage() {
  const { user, logout, refreshUser, replaceToken } = useAuth();
  const navigate = useNavigate();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    if (newPassword !== confirmPassword) {
      setError('The new passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      const result = await changePasswordRequest(currentPassword, newPassword);
      replaceToken(result.token); // other devices are signed out; this one continues
      await refreshUser();
      navigate('/', { replace: true });
    } catch (err) {
      setError(getErrorMessage(err));
      setSubmitting(false);
    }
  };

  return (
    <AuthShell>
      <form onSubmit={handleSubmit} className="av-page">
        <div className="space-y-5">
          <div>
            <span className="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-brand-50 text-brand-700 dark:bg-brand-900/60 dark:text-brand-200">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </span>
            <h1 className="text-3xl">Change password</h1>
            <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">Signed in as <span className="font-medium text-slate-800 dark:text-slate-100">{user.username}</span></p>
          </div>

          {user.mustChangePassword && (
            <div className="rounded-xl border border-gold-200 bg-gold-50 px-3.5 py-3 text-sm text-gold-800 dark:border-gold-700/50 dark:bg-gold-700/20 dark:text-gold-100">
              For your security, please set a new password before continuing.
            </div>
          )}
          {error && (
            <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-900/25 dark:text-red-200">
              <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label className={labelClass} htmlFor="current">Current password</label>
            <input id="current" type="password" className={inputClass} value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)} autoComplete="current-password" required />
          </div>
          <div>
            <label className={labelClass} htmlFor="new">New password</label>
            <input id="new" type="password" className={inputClass} value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)} autoComplete="new-password" required />
            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
              At least 8 characters, with a letter and a number.
            </p>
          </div>
          <div>
            <label className={labelClass} htmlFor="confirm">Confirm new password</label>
            <input id="confirm" type="password" className={inputClass} value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)} autoComplete="new-password" required />
          </div>

          <button type="submit" className={`${primaryButton} h-12 w-full text-[0.95rem]`} disabled={submitting}>
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            Save new password
          </button>

          <div className="text-center text-sm">
            {user.mustChangePassword ? (
              <button type="button" onClick={logout} className="text-slate-500 underline-offset-4 hover:text-brand-700 hover:underline dark:text-slate-400 dark:hover:text-brand-200">
                Log out
              </button>
            ) : (
              <Link to="/" className="text-slate-500 underline-offset-4 hover:text-brand-700 hover:underline dark:text-slate-400 dark:hover:text-brand-200">Back to dashboard</Link>
            )}
          </div>
        </div>
      </form>
    </AuthShell>
  );
}
