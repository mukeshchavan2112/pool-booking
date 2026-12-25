import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Building2,
  CalendarCheck,
  CalendarDays,
  Compass,
  KeyRound,
  Mail,
  UserCheck,
  XCircle,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { authApi } from '../../api/authApi';
import { bookingApi } from '../../api/bookingApi';
import { BookingCard } from '../../components/bookings/BookingCard';
import { Button } from '../../components/common/Button';
import { ConfirmationDialog } from '../../components/common/ConfirmationDialog';
import { EmptyState } from '../../components/common/EmptyState';
import { ErrorState } from '../../components/common/ErrorState';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { PageHeader } from '../../components/common/PageHeader';
import { StatusBadge } from '../../components/common/StatusBadge';
import { StatCard } from '../../components/dashboard/StatCard';
import { useAuth } from '../../hooks/useAuth';
import { DashboardLayout } from '../../layouts/DashboardLayout';
import { extractErrorMessage, isRequestCanceled } from '../../utils/errorUtils';
import { formatBookingDate } from '../../utils/formatters';
import { getPlayerSidebarItems } from './playerNav';

export function PlayerDashboardPage() {
  const { user, refreshUser } = useAuth();
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [ownerModalOpen, setOwnerModalOpen] = useState(false);
  const [upgrading, setUpgrading] = useState(false);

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

  const handleBecomeOwner = async () => {
    setUpgrading(true);
    try {
      await authApi.becomeOwner();
      await refreshUser();
      toast.success('Your account has been upgraded to Venue Owner!');
      setOwnerModalOpen(false);
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to upgrade account role.'));
    } finally {
      setUpgrading(false);
    }
  };

  const handleCancelBooking = async () => {
    if (!bookingToCancel) return;
    setCancelling(true);
    try {
      await bookingApi.cancelBooking(bookingToCancel.id);
      toast.success('Booking cancelled successfully.');
      setBookingToCancel(null);
      await loadBookings();
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Unable to cancel booking.'));
    } finally {
      setCancelling(false);
    }
  };

  const confirmedCount = bookings.filter((b) => b.status === 'confirmed').length;
  const cancelledCount = bookings.filter((b) => b.status === 'cancelled').length;
  const recentBookings = bookings.slice(0, 3);

  return (
    <DashboardLayout
      sidebarTitle="Player Menu"
      sidebarItems={getPlayerSidebarItems(user?.role)}
    >
      <div className="space-y-8">
        <PageHeader
          title={`Welcome back, ${user?.name || 'Player'}`}
          subtitle="Manage your pool reservations, check upcoming slots, and update your account."
          actions={
            <Link to="/venues">
              <Button>
                <Compass className="h-4 w-4" aria-hidden="true" />
                Book a Table
              </Button>
            </Link>
          }
        />

        {/* Profile & Stats */}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-2xl border border-navy-800 bg-navy-900/80 p-5 sm:col-span-2 xl:col-span-1">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-medium text-slate-400">Account Profile</p>
              <StatusBadge status={user?.role} />
            </div>
            <p className="mt-3 truncate text-base font-semibold text-white">{user?.name}</p>
            <p className="mt-1 flex items-center gap-1.5 truncate text-xs text-slate-400">
              <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {user?.email}
            </p>
            {user?.created_at && (
              <p className="mt-2 text-xs text-slate-500">
                Member since {formatBookingDate(user.created_at)}
              </p>
            )}
            <Link
              to="/dashboard/security"
              className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-felt-400 hover:text-felt-300"
            >
              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
              {user?.has_password ? 'Change Password' : 'Add Password Login'}
            </Link>
          </div>

          <StatCard
            label="Total Bookings"
            value={loading ? '—' : bookings.length}
            icon={CalendarDays}
          />
          <StatCard
            label="Confirmed"
            value={loading ? '—' : confirmedCount}
            icon={CalendarCheck}
          />
          <StatCard
            label="Cancelled"
            value={loading ? '—' : cancelledCount}
            icon={XCircle}
          />
        </div>

        {/* Become an Owner Card for Players */}
        {user?.role === 'player' && (
          <section className="rounded-2xl border border-felt-500/30 bg-gradient-to-r from-navy-900 to-navy-850 p-6">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-felt-400">
                  <Building2 className="h-5 w-5" aria-hidden="true" />
                  <h2 className="text-base font-semibold text-white">
                    Own a Pool Hall or Snooker Club?
                  </h2>
                </div>
                <p className="max-w-2xl text-sm text-slate-300">
                  Upgrade your account to Venue Owner to register your venues, configure operating
                  hours and hourly pricing, manage pool tables, and view incoming reservations.
                </p>
              </div>
              <Button onClick={() => setOwnerModalOpen(true)} className="shrink-0">
                <UserCheck className="h-4 w-4" aria-hidden="true" />
                Become a Venue Owner
              </Button>
            </div>
          </section>
        )}

        {/* Recent Bookings */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-white">Recent Bookings</h2>
            <Link
              to="/dashboard/bookings"
              className="inline-flex items-center gap-1 text-sm font-medium text-felt-400 hover:text-felt-300"
            >
              View all
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>

          {loading ? (
            <LoadingSpinner label="Loading booking overview..." />
          ) : error ? (
            <ErrorState message={error} onRetry={loadBookings} />
          ) : recentBookings.length === 0 ? (
            <EmptyState
              icon={CalendarDays}
              title="No bookings yet"
              description="Explore active venues and book your first one-hour pool session."
              action={
                <Link to="/venues">
                  <Button>Browse Venues</Button>
                </Link>
              }
            />
          ) : (
            <div className="space-y-3">
              {recentBookings.map((booking) => (
                <BookingCard
                  key={booking.id}
                  booking={booking}
                  onRequestCancel={setBookingToCancel}
                />
              ))}
            </div>
          )}
        </section>
      </div>

      <ConfirmationDialog
        isOpen={ownerModalOpen}
        onClose={() => !upgrading && setOwnerModalOpen(false)}
        onConfirm={handleBecomeOwner}
        loading={upgrading}
        variant="primary"
        title="Become a Venue Owner"
        message="This will upgrade your account from Player to Venue Owner so you can create venues, add tables, and manage venue bookings. You will still be able to book tables as a player."
        confirmLabel="Confirm Upgrade"
      />

      <ConfirmationDialog
        isOpen={Boolean(bookingToCancel)}
        onClose={() => !cancelling && setBookingToCancel(null)}
        onConfirm={handleCancelBooking}
        loading={cancelling}
        title="Cancel Booking"
        message={
          bookingToCancel
            ? `Are you sure you want to cancel booking #${bookingToCancel.id} at ${bookingToCancel.venue_name} (${bookingToCancel.table_label})?`
            : ''
        }
        confirmLabel="Cancel Booking"
      />
    </DashboardLayout>
  );
}
