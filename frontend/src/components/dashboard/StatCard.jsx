export function StatCard({ label, value, icon: Icon, helperText = null }) {
  return (
    <div className="rounded-2xl border border-navy-800 bg-navy-900/80 p-5">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-medium text-slate-400">{label}</p>
        {Icon && (
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-felt-500/15 text-felt-400">
            <Icon className="h-4 w-4" aria-hidden="true" />
          </div>
        )}
      </div>
      <p className="mt-3 text-2xl font-bold text-white">{value}</p>
      {helperText && <p className="mt-1 text-xs text-slate-400">{helperText}</p>}
    </div>
  );
}
