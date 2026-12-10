import { useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { ArrowRight, CircleAlert, Info, Loader2 } from 'lucide-react';
import AuthShell from '../../components/brand/AuthShell.jsx';
import useAuth from '../../hooks/useAuth';
import useServerWake from '../../hooks/useServerWake';
import { SIGNOUT_MESSAGE_KEY } from '../../context/AuthContext.jsx';
import { getErrorMessage } from '../../utils/errors';
import { inputClass, labelClass, primaryButton } from '../../utils/styles';

export default function LoginPage() {
  const { user, loading, login } = useAuth();
  const location = useLocation();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const server = useServerWake();
  // Why the app signed this person out (expired session, inactivity), shown once.
  const [notice] = useState(() => {
    const text = sessionStorage.getItem(SIGNOUT_MESSAGE_KEY);
    sessionStorage.removeItem(SIGNOUT_MESSAGE_KEY);
    return text;
  });

  // Already signed in (or just signed in): leave this page
  if (!loading && user) {
    const from = location.state?.from?.pathname || '/';
    return <Navigate to={user.mustChangePassword ? '/change-password' : from} replace />;
  }

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await login(username, password);
    } catch (err) {
      setError(getErrorMessage(err));
      setSubmitting(false);
    }
  };

  const box = 'flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-sm';
  return (
    <AuthShell>
      <form onSubmit={handleSubmit} className="av-page">
        <div className="space-y-5">
          <div>
            <h1 className="text-3xl">Welcome back</h1>
            <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">Sign in to your account</p>
          </div>

          {server === 'slow' && !error && (
            <p role="status" className={`${box} border-sky-200 bg-sky-50 text-sky-900 dark:border-sky-800/60 dark:bg-sky-900/25 dark:text-sky-100`}>
              <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
              <span>
                Waking up the server. This can take up to a minute after a quiet period; you can type your
                username and password in the meantime.
              </span>
            </p>
          )}
          {server === 'down' && !error && (
            <p role="alert" className={`${box} border-red-200 bg-red-50 text-red-800 dark:border-red-900/60 dark:bg-red-900/25 dark:text-red-200`}>
              <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>The server cannot be reached right now. Check your internet connection and reload this page in a minute.</span>
            </p>
          )}
          {notice && !error && (
            <div role="status" className={`${box} border-gold-200 bg-gold-50 text-gold-800 dark:border-gold-700/50 dark:bg-gold-700/20 dark:text-gold-100`}>
              <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{notice}</span>
            </div>
          )}

          {error && (
            <div className={`${box} border-red-200 bg-red-50 text-red-800 dark:border-red-900/60 dark:bg-red-900/25 dark:text-red-200`}>
              <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label className={labelClass} htmlFor="username">Username</label>
            <input
              id="username"
              className={inputClass}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              autoFocus
              required
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="password">Password</label>
            <input
              id="password"
              type="password"
              className={inputClass}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
            />
          </div>

          <button type="submit" className={`${primaryButton} group h-12 w-full text-[0.95rem]`} disabled={submitting}>
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            Sign in
            {!submitting && <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" aria-hidden="true" />}
          </button>
          <p className="text-center text-xs text-slate-500 dark:text-slate-400">
            Forgot your password? Ask a cooperative officer to reset it for you.
          </p>
          <p className="text-center text-xs">
            <Link to="/about" className="font-medium text-brand-600 underline-offset-4 hover:underline dark:text-brand-300">About Amity Velora</Link>
          </p>
        </div>
      </form>
    </AuthShell>
  );
}
