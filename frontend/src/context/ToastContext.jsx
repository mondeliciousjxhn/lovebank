import { createContext, useCallback, useMemo, useRef, useState } from 'react';
import { CircleAlert, CircleCheck, Info, X } from 'lucide-react';

export const ToastContext = createContext({ notify: () => {} });

const ICONS = { success: CircleCheck, error: CircleAlert, info: Info };
const TONES = {
  success: 'before:bg-emerald-500',
  error: 'before:bg-red-500',
  info: 'before:bg-gold-300',
};

// Small notifications in the corner for actions that have no message on the page itself
// (for example a finished download). They disappear after a few seconds.
export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id) => setToasts((list) => list.filter((t) => t.id !== id)), []);
  const notify = useCallback((message, tone = 'success') => {
    const id = nextId.current++;
    setToasts((list) => [...list.slice(-2), { id, message, tone }]);
    setTimeout(() => dismiss(id), tone === 'error' ? 7000 : 4000);
  }, [dismiss]);

  const value = useMemo(() => ({ notify }), [notify]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-0 z-[60] flex flex-col items-center gap-2 p-4 sm:items-end sm:p-6">
        {toasts.map((t) => {
          const Icon = ICONS[t.tone] || Info;
          return (
            <div
              key={t.id}
              className={`av-toast pointer-events-auto relative flex w-full max-w-sm items-start gap-3 overflow-hidden rounded-xl bg-brand-900 py-3 pl-5 pr-3 text-sm text-white shadow-xl before:absolute before:inset-y-0 before:left-0 before:w-1 before:content-[''] ${TONES[t.tone] || TONES.info}`}
            >
              <Icon className="mt-px h-4 w-4 shrink-0 text-gold-300" aria-hidden="true" />
              <p className="flex-1">{t.message}</p>
              <button onClick={() => dismiss(t.id)} aria-label="Dismiss notification" className="rounded-md p-0.5 text-white/60 transition hover:text-white">
                <X className="h-4 w-4" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}
