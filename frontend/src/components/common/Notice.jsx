import { CircleAlert, CircleCheck, X } from 'lucide-react';

// A dismissible success (or error) message box.
export default function Notice({ message, tone = 'success', onClose }) {
  if (!message) return null;
  const error = tone === 'error';
  const cls = error
    ? 'border-red-200 bg-red-50 text-red-800 dark:border-red-900/60 dark:bg-red-900/25 dark:text-red-200'
    : 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-900/30 dark:text-emerald-200';
  const Icon = error ? CircleAlert : CircleCheck;
  return (
    <div role="status" className={`av-toast flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${cls}`}>
      <span className="flex items-start gap-2.5">
        <Icon className="mt-px h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{message}</span>
      </span>
      {onClose && (
        <button onClick={onClose} aria-label="Dismiss" className="-m-1 rounded-md p-1 opacity-70 transition hover:opacity-100">
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}
