export function SectionPageSkeleton({ label }: { label?: string }) {
  return (
    <div className="space-y-6 animate-pulse" aria-busy="true" aria-label={`Loading ${label || 'section'}`}>
      {/* Page Header Skeleton */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="space-y-2">
          <div className="h-6 w-52 rounded-lg bg-slate-200" />
          <div className="h-4 w-80 max-w-full rounded-md bg-slate-200/80" />
        </div>
        <div className="h-10 w-36 rounded-xl bg-slate-200" />
      </div>

      {/* Summary Cards Skeleton */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[1, 2, 3, 4].map((idx) => (
          <div
            key={idx}
            className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3"
          >
            <div className="h-3.5 w-24 rounded bg-slate-200" />
            <div className="h-7 w-28 rounded bg-slate-200" />
            <div className="h-3 w-32 rounded bg-slate-100" />
          </div>
        ))}
      </div>

      {/* Main Table / Content Card Skeleton */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="h-5 w-44 rounded bg-slate-200" />
          <div className="h-8 w-56 rounded-lg bg-slate-100" />
        </div>
        <div className="space-y-2.5 pt-2">
          {[1, 2, 3, 4, 5].map((row) => (
            <div key={row} className="h-11 w-full rounded-lg bg-slate-100" />
          ))}
        </div>
      </div>
    </div>
  );
}
