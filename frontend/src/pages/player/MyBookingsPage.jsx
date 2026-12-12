import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, Compass } from 'lucide-react';
import toast from 'react-hot-toast';
import { bookingApi } from '../../api/bookingApi';
import { BookingCard } from '../../components/bookings/BookingCard';
import { Button } from '../../components/common/Button';
import { ConfirmationDialog } from '../../components/common/ConfirmationDialog';
import { EmptyState } from '../../components/common/EmptyState';
import { ErrorState } from '../../components/common/ErrorState';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { PageHeader } from '../../components/common/PageHeader';
import { useAuth } from '../../hooks/useAuth';
import { DashboardLayout } from '../../layouts/DashboardLayout';
import { extractErrorMessage, isRequestCanceled } from '../../utils/errorUtils';
import { getPlayerSidebarItems } from './playerNav';

export function MyBookingsPage() {
  const { user } = useAuth();
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [bookingToCancel, setBookingToCancel] = useState(null);
  const [cancelling, setCancelling] = useState(false);
  const abortRef = useRef(null);

  const loadBookings = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);
    try {
      const data = await bookingApi.getMyBookings({ signal: controller.signal });
      if (controller.signal.aborted) return;
      setBookings(Array.isArray(data) ? data : []);
    } catch (err) {
      if (isRequestCanceled(err) || controller.signal.aborted) return;
      setError(extractErrorMessage(err, 'Unable to load your bookings.'));
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    loadBookings();
    return () => abortRef.current?.abort();
  }, [loadBookings]);

  const handleConfirmCancel = async () => {
    if (!bookingToCancel) return;
    setCancelling(true);
    try {
      await bookingApi.cancelBooking(bookingToCancel.id);
      toast.success(`Booking #${bookingToCancel.id} has been cancelled.`);
      setBookingToCancel(null);
      await loadBookings();
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Unable to cancel booking.'));
    } finally {
      setCancelling(false);
    }
  };

  return (
    <DashboardLayout
      sidebarTitle="Player Menu"
      sidebarItems={getPlayerSidebarItems(user?.role)}
    >
      <div className="space-y-6">
        <PageHeader
          title="My Bookings"
          subtitle="All of your confirmed and cancelled one-hour reservations, newest first."
          actions={
            <Link to="/venues">
              <Button>
                <Compass className="h-4 w-4" aria-hidden="true" />
                New Booking
              </Button>
            </Link>
          }
        />

        {loading ? (
          <LoadingSpinner label="Loading your reservations..." />
        ) : error ? (
          <ErrorState
            title="Could not load bookings"
            message={error}
            onRetry={loadBookings}
          />
        ) : bookings.length === 0 ? (
          <EmptyState
            icon={CalendarDays}
            title="You have no bookings yet"
            description="Find a pool venue near you and reserve an available one-hour table slot."
            action={
              <Link to="/venues">
                <Button>Explore Venues</Button>
              </Link>
            }
          />
        ) : (
          <div className="space-y-4">
            {bookings.map((booking) => (
              <BookingCard
                key={booking.id}
                booking={booking}
                onRequestCancel={setBookingToCancel}
              />
            ))}
          </div>
        )}
      </div>

      <ConfirmationDialog
        isOpen={Boolean(bookingToCancel)}
        onClose={() => !cancelling && setBookingToCancel(null)}
        onConfirm={handleConfirmCancel}
        loading={cancelling}
        title="Confirm Cancellation"
        message={
          bookingToCancel
            ? `Cancel booking #${bookingToCancel.id} for ${bookingToCancel.table_label} at ${bookingToCancel.venue_name}? This action cannot be undone.`
            : ''
        }
        confirmLabel="Yes, Cancel Booking"
      />
    </DashboardLayout>
  );
}
