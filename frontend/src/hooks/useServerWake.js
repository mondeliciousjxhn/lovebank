import { useEffect, useState } from 'react';
import api from '../services/api';

// On Render's free plan the server sleeps after 15 minutes without visitors and needs up to a minute
// to wake up. The login page "knocks" as soon as it opens (so the server is awake by the time the
// person has typed their password) and reports 'slow' if the answer takes more than 3 seconds.
export const SLOW_AFTER_MS = 3000;

export default function useServerWake() {
  const [state, setState] = useState('checking'); // checking | slow | ready | down
  useEffect(() => {
    let active = true;
    const slowTimer = setTimeout(() => active && setState((s) => (s === 'checking' ? 'slow' : s)), SLOW_AFTER_MS);
    api
      .get('/health', { timeout: 90000 })
      .then(() => active && setState('ready'))
      .catch(() => active && setState('down'))
      .finally(() => clearTimeout(slowTimer));
    return () => {
      active = false;
      clearTimeout(slowTimer);
    };
  }, []);
  return state;
}
