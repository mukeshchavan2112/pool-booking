import { Calendar, Clock, Disc, Hash } from 'lucide-react';
import {
  canCancelBooking,
  formatBookingDate,
  formatCurrency,
  formatGameType,
  formatSlotTime,
} from '../../utils/formatters';
import { Button } from '../common/Button';
import { StatusBadge } from '../common/StatusBadge';

export function BookingCard({ booking, onRequestCancel }) {
  const { allowed: isCancellable, reason: cancelReason } = canCancelBooking(booking);

  return (
    <article className="flex flex-col justify-between gap-4 rounded-2xl border border-navy-800 bg-navy-900/80 p-5 sm:flex-row sm:items-center">
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <h3 className="text-base font-semibold text-white">{booking.venue_name}</h3>
          <StatusBadge status={booking.status} />
          <span className="inline-flex items-center gap-1 rounded-md bg-navy-850 px-2 py-0.5 text-xs text-slate-400">
            <Hash className="h-3 w-3" aria-hidden="true" />
            {booking.id}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm text-slate-300">
          <span className="inline-flex items-center gap-1.5">
            <Disc className="h-4 w-4 text-felt-400" aria-hidden="true" />
            {booking.table_label} · {formatGameType(booking.game_type)}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Calendar className="h-4 w-4 text-felt-400" aria-hidden="true" />
            {formatBookingDate(booking.start_time)}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Clock className="h-4 w-4 text-felt-400" aria-hidden="true" />
            {formatSlotTime(booking.start_time)} – {formatSlotTime(booking.end_time)} IST
          </span>
        </div>

        {booking.status === 'confirmed' && !isCancellable && cancelReason && (
          <p className="text-xs text-amber-300/90">{cancelReason}</p>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-navy-800 pt-3 sm:border-t-0 sm:pt-0 sm:flex-col sm:items-end">
        <div className="text-right">
          <p className="text-xs text-slate-400">Price snapshot</p>
          <p className="text-lg font-bold text-white">
            {formatCurrency(booking.price_at_booking)}
          </p>
        </div>

        {booking.status === 'confirmed' && (
          <Button
            size="sm"
            variant="danger"
            disabled={!isCancellable}
            onClick={() => onRequestCancel(booking)}
            title={!isCancellable ? cancelReason : 'Cancel this booking'}
          >
            Cancel Booking
          </Button>
        )}
      </div>
    </article>
  );
}
