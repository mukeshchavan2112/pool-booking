import { CheckCircle2, Clock, Lock } from 'lucide-react';
import { formatCurrency, formatSlotTime } from '../../utils/formatters';
import { EmptyState } from '../common/EmptyState';
import { ErrorState } from '../common/ErrorState';
import { LoadingSpinner } from '../common/LoadingSpinner';

export function AvailabilityGrid({
  slots = [],
  loading = false,
  error = null,
  onRetry = null,
  onSelectSlot,
  pricePerHour,
}) {
  if (loading) {
    return <LoadingSpinner label="Loading table availability..." />;
  }

  if (error) {
    return (
      <ErrorState
        title="Could not load availability"
        message={error}
        onRetry={onRetry}
      />
    );
  }

  if (!slots || slots.length === 0) {
    return (
      <EmptyState
        icon={Clock}
        title="No slots configured for this date"
        description="This venue has no operating hour slots available for the selected date."
      />
    );
  }

  const nowMs = Date.now();

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300">
        <span className="inline-flex items-center gap-1.5">
          <CheckCircle2 className="h-4 w-4 text-felt-400" aria-hidden="true" />
          <span>Available</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Lock className="h-4 w-4 text-rose-400" aria-hidden="true" />
          <span>Booked</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Clock className="h-4 w-4 text-slate-500" aria-hidden="true" />
          <span>Past</span>
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {slots.map((slot) => {
          const isPast = new Date(slot.start_time).getTime() <= nowMs;
          const isAvailable = Boolean(slot.available) && !isPast;
          const status = isAvailable ? 'available' : isPast ? 'past' : 'booked';

          const startLabel = formatSlotTime(slot.start_time);
          const endLabel = formatSlotTime(slot.end_time);

          if (status === 'available') {
            return (
              <button
                key={slot.start_time}
                type="button"
                onClick={() => onSelectSlot(slot)}
                className="flex flex-col items-start justify-between rounded-xl border border-felt-500/40 bg-felt-500/10 p-4 text-left transition-all hover:border-felt-400 hover:bg-felt-500/20 focus:outline-none focus:ring-2 focus:ring-felt-500"
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-white">
                    {startLabel} – {endLabel}
                  </span>
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-felt-400" aria-hidden="true" />
                </div>
                <div className="mt-3 flex w-full items-center justify-between text-xs">
                  <span className="font-medium text-felt-300">Available</span>
                  {pricePerHour && (
                    <span className="font-semibold text-slate-200">
                      {formatCurrency(pricePerHour)}
                    </span>
                  )}
                </div>
              </button>
            );
          }

          if (status === 'booked') {
            return (
              <div
                key={slot.start_time}
                aria-disabled="true"
                className="flex flex-col justify-between rounded-xl border border-rose-500/25 bg-rose-950/20 p-4 opacity-80"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-slate-300">
                    {startLabel} – {endLabel}
                  </span>
                  <Lock className="h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
                </div>
                <span className="mt-3 text-xs font-medium text-rose-300">Booked</span>
              </div>
            );
          }

          return (
            <div
              key={slot.start_time}
              aria-disabled="true"
              className="flex flex-col justify-between rounded-xl border border-navy-800 bg-navy-900/50 p-4 opacity-60"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium text-slate-400">
                  {startLabel} – {endLabel}
                </span>
                <Clock className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
              </div>
              <span className="mt-3 text-xs font-medium text-slate-500">Past</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
