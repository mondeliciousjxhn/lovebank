import { useEffect } from 'react';

const LAST_ACTIVITY_KEY = 'lovebank_last_activity';
const EVENTS = ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart'];

// Signs the user out after `minutes` without activity in any LoveBank tab of this browser.
export default function useIdleLogout(onIdle, minutes = 30) {
  useEffect(() => {
    const limit = minutes * 60 * 1000;
    let lastWrite = 0;
    const touch = () => {
      const now = Date.now();
      if (now - lastWrite > 5000) { // write at most every 5 seconds
        lastWrite = now;
        localStorage.setItem(LAST_ACTIVITY_KEY, String(now));
      }
    };
    localStorage.setItem(LAST_ACTIVITY_KEY, String(Date.now()));
    EVENTS.forEach((e) => window.addEventListener(e, touch, { passive: true }));
    const timer = setInterval(() => {
      const last = Number(localStorage.getItem(LAST_ACTIVITY_KEY)) || Date.now();
      if (Date.now() - last >= limit) onIdle();
    }, 15000);
    return () => {
      EVENTS.forEach((e) => window.removeEventListener(e, touch));
      clearInterval(timer);
    };
  }, [onIdle, minutes]);
}
