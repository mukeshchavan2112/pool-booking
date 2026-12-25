import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Clock, Disc, IndianRupee, MapPin } from 'lucide-react';
import toast from 'react-hot-toast';
import { bookingApi } from '../../api/bookingApi';
import { tableApi } from '../../api/tableApi';
import { venueApi } from '../../api/venueApi';
import { BookingConfirmationModal } from '../../components/bookings/BookingConfirmationModal';
import { Button } from '../../components/common/Button';
import { EmptyState } from '../../components/common/EmptyState';
import { ErrorState } from '../../components/common/ErrorState';
import { Input } from '../../components/common/Input';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { AvailabilityGrid } from '../../components/venues/AvailabilityGrid';
import { TableCard } from '../../components/venues/TableCard';
import { useAuth } from '../../hooks/useAuth';
import { PublicLayout } from '../../layouts/PublicLayout';
import {
  clearPendingBookingIntent,
  getPendingBookingIntent,
  savePendingBookingIntent,
} from '../../utils/bookingIntent';
import { extractErrorMessage, isRequestCanceled } from '../../utils/errorUtils';
import {
  formatCurrency,
  formatOperatingTime,
  getTodayIstDateString,
} from '../../utils/formatters';

export function VenueDetailsPage() {
  const { venueId } = useParams();
  const { isAuthenticated, isLoading: isAuthLoading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [venue, setVenue] = useState(null);
  const [venueLoading, setVenueLoading] = useState(true);
  const [venueError, setVenueError] = useState(null);

  const [selectedTable, setSelectedTable] = useState(null);
  const [selectedDate, setSelectedDate] = useState(() => getTodayIstDateString());

  const [slots, setSlots] = useState([]);
  const [availLoading, setAvailLoading] = useState(false);
  const [availError, setAvailError] = useState(null);

  const [pendingSlot, setPendingSlot] = useState(null);
  const [bookingSubmitting, setBookingSubmitting] = useState(false);
  const [conflictBanner, setConflictBanner] = useState(null);

  const venueAbortRef = useRef(null);
  const availAbortRef = useRef(null);
  const awaitingIntentRef = useRef(null);
  const isAuthenticatedRef = useRef(isAuthenticated);
  isAuthenticatedRef.current = isAuthenticated;

  const applyPendingIntentIfPresent = useCallback(
    (venueData) => {
      if (!venueData || !isAuthenticatedRef.current) return false;
      const pendingIntent = getPendingBookingIntent(venueId);
      if (!pendingIntent) return false;

      const matchedTable = venueData.tables?.find(
        (t) => Number(t.id) === Number(pendingIntent.tableId)
      );
      if (matchedTable) {
        awaitingIntentRef.current = pendingIntent;
        setSelectedTable(matchedTable);
        setSelectedDate(pendingIntent.date);
        return true;
      }

      clearPendingBookingIntent();
      setConflictBanner(
        'The previously selected table is no longer available. Please choose another table.'
      );
      return false;
    },
    [venueId]
  );

  const loadVenueDetail = useCallback(async () => {
    venueAbortRef.current?.abort();
    const controller = new AbortController();
    venueAbortRef.current = controller;

    setVenueLoading(true);
    setVenueError(null);
    try {
      const data = await venueApi.getVenueDetail(venueId, { signal: controller.signal });
      if (controller.signal.aborted) return;
      setVenue(data);

      if (applyPendingIntentIfPresent(data)) {
        return;
      }

      setSelectedTable((prev) => {
        if (prev && data.tables?.some((t) => t.id === prev.id)) {
          return prev;
        }
        return data.tables?.[0] || null;
      });
    } catch (err) {
      if (isRequestCanceled(err) || controller.signal.aborted) return;
      setVenueError(extractErrorMessage(err, 'Unable to load venue details.'));
    } finally {
      if (!controller.signal.aborted) {
        setVenueLoading(false);
      }
    }
  }, [venueId, applyPendingIntentIfPresent]);

  useEffect(() => {
    if (isAuthLoading) return undefined;
    loadVenueDetail();
    return () => venueAbortRef.current?.abort();
  }, [isAuthLoading, loadVenueDetail]);

  useEffect(() => {
    if (isAuthLoading || !isAuthenticated || !venue || awaitingIntentRef.current) {
      return;
    }
    applyPendingIntentIfPresent(venue);
  }, [venue, isAuthenticated, isAuthLoading, applyPendingIntentIfPresent]);

  const loadAvailability = useCallback(async () => {
    availAbortRef.current?.abort();
    if (!selectedTable || !selectedDate) {
      setSlots([]);
      setAvailLoading(false);
      return;
    }
    const controller = new AbortController();
    availAbortRef.current = controller;

    setAvailLoading(true);
    setAvailError(null);
    try {
      const data = await tableApi.getTableAvailability(
        selectedTable.id,
        selectedDate,
        { signal: controller.signal }
      );
      if (controller.signal.aborted) return;
      const fetchedSlots = data.slots || [];
      setSlots(fetchedSlots);

      const pendingIntent = awaitingIntentRef.current;
      if (
        pendingIntent &&
        Number(pendingIntent.tableId) === Number(selectedTable.id) &&
        pendingIntent.date === selectedDate
      ) {
        awaitingIntentRef.current = null;
        clearPendingBookingIntent();
        const targetTimeMs = Date.parse(pendingIntent.startTime);
        const matchedSlot = fetchedSlots.find(
          (slot) => Date.parse(slot.start_time) === targetTimeMs
        );
        if (matchedSlot && matchedSlot.available) {
          setPendingSlot(matchedSlot);
        } else {
          const unavailableMsg =
            'Your selected slot is no longer available. Please choose another available time.';
          setConflictBanner(unavailableMsg);
          toast.error(unavailableMsg);
        }
      }
    } catch (err) {
      if (isRequestCanceled(err) || controller.signal.aborted) return;
      setAvailError(extractErrorMessage(err, 'Failed to fetch table availability.'));
    } finally {
      if (!controller.signal.aborted) {
        setAvailLoading(false);
      }
    }
  }, [selectedTable, selectedDate]);

  useEffect(() => {
    loadAvailability();
    return () => availAbortRef.current?.abort();
  }, [loadAvailability]);

  const handleSelectSlot = (slot) => {
    setConflictBanner(null);
    if (!isAuthenticated) {
      savePendingBookingIntent({
        venueId,
        tableId: selectedTable?.id,
        date: selectedDate,
        startTime: slot.start_time,
      });
      toast('Please sign in to confirm your booking.');
      navigate('/login', { state: { from: location } });
      return;
    }
    setPendingSlot(slot);
  };

  const handleConfirmBooking = async () => {
    if (!selectedTable || !pendingSlot) return;

    setBookingSubmitting(true);
    setConflictBanner(null);
    try {
      await bookingApi.createBooking({
        table_id: selectedTable.id,
        start_time: pendingSlot.start_time,
      });
      toast.success('Booking confirmed! View it anytime in My Bookings.');
      setPendingSlot(null);
      await loadAvailability();
    } catch (err) {
      if (err?.response?.status === 409) {
        const conflictMsg = 'Someone just booked this slot. Please select another time.';
        setConflictBanner(conflictMsg);
        toast.error(conflictMsg);
        setPendingSlot(null);
        await loadAvailability();
      } else {
        toast.error(extractErrorMessage(err, 'Unable to create booking.'));
      }
    } finally {
      setBookingSubmitting(false);
    }
  };

  return (
    <PublicLayout>
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <Link
          to="/venues"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-400 hover:text-felt-300"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Venues
        </Link>

        {venueLoading ? (
          <LoadingSpinner label="Loading venue details..." />
        ) : venueError ? (
          <div className="mt-6">
            <ErrorState
              title="Venue unavailable"
              message={venueError}
              onRetry={loadVenueDetail}
            />
          </div>
        ) : venue ? (
          <div className="mt-6 space-y-8">
            {/* Venue Header Card */}
            <section className="rounded-2xl border border-navy-800 bg-navy-900/80 p-6 sm:p-8">
              <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-navy-700 bg-navy-850 px-3 py-1 text-xs font-medium text-felt-300">
                    <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                    {venue.city}
                  </span>
                  <h1 className="mt-3 text-3xl font-bold text-white">{venue.name}</h1>
                  <p className="mt-2 text-sm text-slate-300">{venue.address}</p>
                </div>

                <div className="flex flex-wrap gap-4 sm:gap-6">
                  <div className="rounded-xl border border-navy-800 bg-navy-950/70 px-4 py-3">
                    <p className="text-xs text-slate-400">Hourly Rate</p>
                    <p className="mt-1 flex items-center gap-1 text-xl font-bold text-felt-400">
                      <IndianRupee className="h-4 w-4" aria-hidden="true" />
                      {formatCurrency(venue.price_per_hour).replace('₹', '')}
                      <span className="text-xs font-normal text-slate-400">/ hr</span>
                    </p>
                  </div>

                  <div className="rounded-xl border border-navy-800 bg-navy-950/70 px-4 py-3">
                    <p className="text-xs text-slate-400">Operating Hours (IST)</p>
                    <p className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-white">
                      <Clock className="h-4 w-4 text-felt-400" aria-hidden="true" />
                      {formatOperatingTime(venue.open_time)} –{' '}
                      {formatOperatingTime(venue.close_time)}
                    </p>
                  </div>
                </div>
              </div>
            </section>

            {/* Tables + Availability Split */}
            <div className="grid gap-8 lg:grid-cols-12">
              <section className="space-y-4 lg:col-span-4">
                <h2 className="text-lg font-semibold text-white">Select a Pool Table</h2>
                {!venue.tables || venue.tables.length === 0 ? (
                  <EmptyState
                    icon={Disc}
                    title="No active tables"
                    description="This venue currently has no active pool tables available for booking."
                  />
                ) : (
                  <div className="space-y-3">
                    {venue.tables.map((table) => (
                      <TableCard
                        key={table.id}
                        table={table}
                        selected={selectedTable?.id === table.id}
                        onSelect={(tbl) => {
                          setConflictBanner(null);
                          setSelectedTable(tbl);
                        }}
                      />
                    ))}
                  </div>
                )}
              </section>

              <section className="space-y-5 lg:col-span-8">
                <div className="flex flex-col justify-between gap-4 rounded-2xl border border-navy-800 bg-navy-900/70 p-5 sm:flex-row sm:items-end">
                  <div>
                    <h2 className="text-lg font-semibold text-white">
                      Hourly Slot Availability
                    </h2>
                    <p className="mt-1 text-xs text-slate-400">
                      {selectedTable
                        ? `Showing slots for ${selectedTable.label} in Asia/Kolkata time.`
                        : 'Select an active table to inspect hourly slots.'}
                    </p>
                  </div>

                  <div className="w-full sm:w-52">
                    <Input
                      type="date"
                      label="Booking date"
                      min={getTodayIstDateString()}
                      value={selectedDate}
                      onChange={(e) => {
                        setConflictBanner(null);
                        setSelectedDate(e.target.value);
                      }}
                    />
                  </div>
                </div>

                {conflictBanner && (
                  <div
                    role="alert"
                    className="rounded-xl border border-amber-500/40 bg-amber-950/30 p-4 text-sm text-amber-200"
                  >
                    {conflictBanner}
                  </div>
                )}

                {!isAuthenticated && selectedTable && (
                  <div className="flex flex-col items-start justify-between gap-3 rounded-xl border border-navy-700 bg-navy-900/60 p-4 sm:flex-row sm:items-center">
                    <p className="text-xs text-slate-300">
                      Sign in with email or Google to reserve any available slot.
                    </p>
                    <Link to="/login" state={{ from: location }}>
                      <Button size="sm" variant="secondary">
                        Sign in to Book
                      </Button>
                    </Link>
                  </div>
                )}

                {selectedTable ? (
                  <AvailabilityGrid
                    slots={slots}
                    loading={availLoading}
                    error={availError}
                    onRetry={loadAvailability}
                    onSelectSlot={handleSelectSlot}
                    pricePerHour={venue.price_per_hour}
                  />
                ) : (
                  <EmptyState
                    icon={Disc}
                    title="No table selected"
                    description="Choose a table on the left to view available one-hour slots."
                  />
                )}
              </section>
            </div>
          </div>
        ) : null}

        <BookingConfirmationModal
          isOpen={Boolean(pendingSlot)}
          onClose={() => {
            if (!bookingSubmitting) setPendingSlot(null);
          }}
          onConfirm={handleConfirmBooking}
          loading={bookingSubmitting}
          venue={venue}
          table={selectedTable}
          slot={pendingSlot}
        />
      </div>
    </PublicLayout>
  );
}
