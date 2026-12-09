// Loading placeholders that keep the page's shape while data arrives.
export function Skeleton({ className = 'h-4 w-full' }) {
  return <span className={`av-skeleton block ${className}`} aria-hidden="true" />;
}

// Replaces a full-page spinner: a title line, a row of cards and a table.
export function PageSkeleton() {
  return (
    <div className="space-y-6" role="status" aria-label="Loading">
      <Skeleton className="h-8 w-56" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="rounded-2xl bg-white p-5 shadow dark:bg-slate-800">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="mt-3 h-7 w-32" />
          </div>
        ))}
      </div>
      <div className="space-y-3 rounded-2xl bg-white p-5 shadow dark:bg-slate-800">
        {[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-4 w-full" />)}
      </div>
    </div>
  );
}

// Used inside a table cell while a list loads.
export function SkeletonLines({ lines = 3 }) {
  return (
    <span className="mx-auto block max-w-xl space-y-2.5 py-2 text-left" role="status" aria-label="Loading">
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} className={`h-3.5 ${i % 2 ? 'w-4/5' : 'w-full'}`} />
      ))}
    </span>
  );
}
