export function SkeletonCard() {
  return (
    <div className="animate-pulse rounded-2xl border border-navy-800 bg-navy-900/70 p-6">
      <div className="h-5 w-2/3 rounded bg-navy-800" />
      <div className="mt-3 h-4 w-1/3 rounded bg-navy-800" />
      <div className="mt-5 space-y-2.5">
        <div className="h-3.5 w-full rounded bg-navy-800" />
        <div className="h-3.5 w-4/5 rounded bg-navy-800" />
      </div>
      <div className="mt-6 flex items-center justify-between">
        <div className="h-6 w-20 rounded bg-navy-800" />
        <div className="h-9 w-28 rounded-lg bg-navy-800" />
      </div>
    </div>
  );
}

export function SkeletonList({ count = 6 }) {
  return (
    <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3" aria-label="Loading content">
      {Array.from({ length: count }).map((_, index) => (
        <SkeletonCard key={index} />
      ))}
    </div>
  );
}
