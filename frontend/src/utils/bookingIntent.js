export const PENDING_BOOKING_INTENT_KEY = 'cueslot_pending_booking_intent';
export const BOOKING_INTENT_TTL_MS = 30 * 60 * 1000;

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function savePendingBookingIntent(intent, ttlMs = BOOKING_INTENT_TTL_MS) {
  if (!intent || !intent.venueId || !intent.tableId || !intent.date || !intent.startTime) {
    return;
  }
  const tableId = Number(intent.tableId);
  if (!Number.isInteger(tableId) || tableId <= 0) {
    return;
  }
  try {
    sessionStorage.setItem(
      PENDING_BOOKING_INTENT_KEY,
      JSON.stringify({
        venueId: String(intent.venueId),
        tableId,
        date: String(intent.date),
        startTime: String(intent.startTime),
        expiresAt: Date.now() + ttlMs,
      })
    );
  } catch {
    // Ignore storage quota / private mode failures cleanly
  }
}

export function getPendingBookingIntent(expectedVenueId) {
  try {
    const raw = sessionStorage.getItem(PENDING_BOOKING_INTENT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);

    const tableId = Number(parsed?.tableId);
    const expiresAt = Number(parsed?.expiresAt);
    const isValidShape =
      Boolean(parsed) &&
      typeof parsed.venueId !== 'undefined' &&
      String(parsed.venueId) === String(expectedVenueId) &&
      Number.isInteger(tableId) &&
      tableId > 0 &&
      typeof parsed.date === 'string' &&
      DATE_PATTERN.test(parsed.date) &&
      typeof parsed.startTime === 'string' &&
      Number.isFinite(Date.parse(parsed.startTime)) &&
      Number.isFinite(expiresAt) &&
      expiresAt > Date.now();

    if (!isValidShape) {
      clearPendingBookingIntent();
      return null;
    }

    return {
      venueId: String(parsed.venueId),
      tableId,
      date: parsed.date,
      startTime: parsed.startTime,
      expiresAt,
    };
  } catch {
    clearPendingBookingIntent();
    return null;
  }
}

export function clearPendingBookingIntent() {
  try {
    sessionStorage.removeItem(PENDING_BOOKING_INTENT_KEY);
  } catch {
    // Ignore storage failures
  }
}
