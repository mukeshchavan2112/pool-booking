import { Calendar, Clock, Disc, IndianRupee, MapPin } from 'lucide-react';
import {
  formatBookingDate,
  formatCurrency,
  formatGameType,
  formatSlotTime,
} from '../../utils/formatters';
import { Button } from '../common/Button';
import { Modal } from '../common/Modal';

export function BookingConfirmationModal({
  isOpen,
  onClose,
  onConfirm,
  loading = false,
  venue,
  table,
  slot,
}) {
  if (!venue || !table || !slot) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Confirm Table Booking"
      description="Review your fixed one-hour reservation details before confirming."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button variant="primary" onClick={onConfirm} loading={loading}>
            Confirm Booking
          </Button>
        </>
      }
    >
      <div className="space-y-3 rounded-xl border border-navy-800 bg-navy-950/70 p-4 text-sm">
        <div className="flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-2 text-slate-400">
            <MapPin className="h-4 w-4 text-felt-400" aria-hidden="true" />
            Venue
          </span>
          <span className="font-medium text-white">{venue.name}</span>
        </div>

        <div className="flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-2 text-slate-400">
            <Disc className="h-4 w-4 text-felt-400" aria-hidden="true" />
            Table
          </span>
          <span className="font-medium text-white">
            {table.label} ({formatGameType(table.game_type)})
          </span>
        </div>

        <div className="flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-2 text-slate-400">
            <Calendar className="h-4 w-4 text-felt-400" aria-hidden="true" />
            Date
          </span>
          <span className="font-medium text-white">
            {formatBookingDate(slot.start_time)}
          </span>
        </div>

        <div className="flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-2 text-slate-400">
            <Clock className="h-4 w-4 text-felt-400" aria-hidden="true" />
            Time (IST)
          </span>
          <span className="font-medium text-white">
            {formatSlotTime(slot.start_time)} – {formatSlotTime(slot.end_time)}
          </span>
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-navy-800 pt-3">
          <span className="inline-flex items-center gap-2 text-slate-300 font-medium">
            <IndianRupee className="h-4 w-4 text-felt-400" aria-hidden="true" />
            Total Price
          </span>
          <span className="text-base font-bold text-felt-400">
            {formatCurrency(venue.price_per_hour)}
          </span>
        </div>
      </div>
    </Modal>
  );
}
