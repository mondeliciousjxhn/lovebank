import { Emblem } from '../brand/Logo.jsx';

export default function FullPageSpinner() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-slate-50 dark:bg-slate-900" role="status" aria-label="Loading">
      <Emblem className="h-14 w-14 animate-pulse" />
      <span className="h-0.5 w-24 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
        <span className="av-skeleton block h-full w-full bg-transparent" />
      </span>
    </div>
  );
}
