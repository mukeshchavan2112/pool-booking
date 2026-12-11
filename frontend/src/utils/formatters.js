export const IST_TIMEZONE = 'Asia/Kolkata';

export const GAME_TYPE_OPTIONS = [
  { value: '8-ball', label: '8-Ball' },
  { value: '9-ball', label: '9-Ball' },
  { value: 'snooker', label: 'Snooker' },
];

export const WHOLE_HOUR_OPTIONS = Array.from({ length: 24 }, (_, hour) => {
  const padded = String(hour).padStart(2, '0');
  const period = hour >= 12 ? 'PM' : 'AM';
  const displayHour = hour % 12 === 0 ? 12 : hour % 12;
  return {
    value: `${padded}:00:00`,
    label: `${displayHour}:00 ${period}`,
  };
});

export function formatCurrency(amount) {
  const numeric = typeof amount === 'string' ? Number.parseFloat(amount) : Number(amount);
  if (Number.isNaN(numeric)) return '₹0';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: numeric % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(numeric);
}

export function formatOperatingTime(timeString) {
  if (!timeString) return '';
  const [hourRaw, minuteRaw = '00'] = timeString.split(':');
  const hour = Number.parseInt(hourRaw, 10);
  if (Number.isNaN(hour)) return timeString;
  const period = hour >= 12 ? 'PM' : 'AM';
  const displayHour = hour % 12 === 0 ? 12 : hour % 12;
  return `${displayHour}:${minuteRaw} ${period}`;
}

export function formatSlotTime(isoString) {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: IST_TIMEZONE,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

export function formatBookingDate(isoString) {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: IST_TIMEZONE,
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function formatDateTime(isoString) {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: IST_TIMEZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

export function getTodayIstDateString() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: IST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export function formatGameType(gameType) {
  const match = GAME_TYPE_OPTIONS.find((opt) => opt.value === gameType);
  return match ? match.label : gameType;
}

export function canCancelBooking(booking) {
  if (!booking) {
    return { allowed: false, reason: 'Invalid booking' };
  }
  if (booking.status !== 'confirmed') {
    return { allowed: false, reason: 'Booking is already cancelled' };
  }
  const startMs = new Date(booking.start_time).getTime();
  const oneHourMs = 60 * 60 * 1000;
  if (startMs - Date.now() < oneHourMs) {
    return {
      allowed: false,
      reason: 'Cancellation is only allowed at least 1 hour before start time',
    };
  }
  return { allowed: true, reason: null };
}
