import { createContext, useCallback, useEffect, useMemo, useState } from 'react';
import { TOKEN_KEY } from '../services/api';
import { loginRequest, logoutRequest, getMe } from '../services/authApi';

export const AuthContext = createContext(null);

// A message for the login page after the app signs someone out (kept for this browser tab only).
export const SIGNOUT_MESSAGE_KEY = 'lovebank_signout_message';
const setSignoutMessage = (text) => { if (text) sessionStorage.setItem(SIGNOUT_MESSAGE_KEY, text); };

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  // On page load: if a token exists, ask the server who we are
  useEffect(() => {
    const token = localStorage.getItem(TOKEN_KEY);
    if (!token) {
      setLoading(false);
      return;
    }
    getMe()
      .then(setUser)
      .catch(() => localStorage.removeItem(TOKEN_KEY))
      .finally(() => setLoading(false));
  }, []);

  // The API layer announces when the server rejected our token
  useEffect(() => {
    const handleUnauthorized = (event) => {
      setSignoutMessage(event.detail?.message || 'Your session has expired. Please log in again.');
      setUser(null);
    };
    window.addEventListener('auth:unauthorized', handleUnauthorized);
    return () => window.removeEventListener('auth:unauthorized', handleUnauthorized);
  }, []);

  const login = useCallback(async (username, password) => {
    const { token, user: loggedInUser } = await loginRequest(username, password);
    localStorage.setItem(TOKEN_KEY, token);
    setUser(loggedInUser);
    return loggedInUser;
  }, []);

  // reason: optional message shown on the login page (e.g. after 30 minutes without activity).
  const logout = useCallback(async (reason) => {
    try {
      await logoutRequest();
    } catch {
      // Even if the server can't be reached, sign out locally.
    }
    localStorage.removeItem(TOKEN_KEY);
    if (typeof reason === 'string') setSignoutMessage(reason);
    setUser(null);
  }, []);

  // After a password change the server sends a new token (older ones stop working).
  const replaceToken = useCallback((token) => {
    if (token) localStorage.setItem(TOKEN_KEY, token);
  }, []);

  const refreshUser = useCallback(async () => {
    const fresh = await getMe();
    setUser(fresh);
    return fresh;
  }, []);

  const value = useMemo(
    () => ({ user, loading, login, logout, refreshUser, replaceToken }),
    [user, loading, login, logout, refreshUser, replaceToken]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
