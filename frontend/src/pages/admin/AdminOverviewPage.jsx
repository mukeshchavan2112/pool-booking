import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Building2, CalendarDays, Users } from 'lucide-react';
import { adminApi } from '../../api/adminApi';
import { venueApi } from '../../api/venueApi';
import { Button } from '../../components/common/Button';
import { ErrorState } from '../../components/common/ErrorState';
import { PageHeader } from '../../components/common/PageHeader';
import { StatCard } from '../../components/dashboard/StatCard';
import { DashboardLayout } from '../../layouts/DashboardLayout';
import { extractErrorMessage, isRequestCanceled } from '../../utils/errorUtils';
import { ADMIN_SIDEBAR_ITEMS } from './adminNav';

export function AdminOverviewPage() {
  const [counts, setCounts] = useState({ users: 0, bookings: 0, activeVenues: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const abortRef = useRef(null);

  const loadSummary = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);
    try {
      const [usersRes, bookingsRes, venuesRes] = await Promise.all([
        adminApi.listUsers({ page: 1, page_size: 1 }, { signal: controller.signal }),
        adminApi.listBookings({ page: 1, page_size: 1 }, { signal: controller.signal }),
        venueApi.listVenues({ page: 1, page_size: 1 }, { signal: controller.signal }),
      ]);
      if (controller.signal.aborted) return;
      setCounts({
        users: usersRes.total ?? 0,
        bookings: bookingsRes.total ?? 0,
        activeVenues: venuesRes.total ?? 0,
      });
    } catch (err) {
      if (isRequestCanceled(err) || controller.signal.aborted) return;
      setError(extractErrorMessage(err, 'Unable to load admin summary.'));
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    loadSummary();
    return () => abortRef.current?.abort();
  }, [loadSummary]);

  return (
    <DashboardLayout sidebarTitle="Admin Console" sidebarItems={ADMIN_SIDEBAR_ITEMS}>
      <div className="space-y-8">
        <PageHeader
          title="Admin Overview"
          subtitle="Platform-wide oversight across users, active venues, and reservations."
        />

        {error ? (
          <ErrorState message={error} onRetry={loadSummary} />
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-3">
              <StatCard
                label="Total Users"
                value={loading ? '—' : counts.users}
                icon={Users}
              />
              <StatCard
                label="Total Bookings"
                value={loading ? '—' : counts.bookings}
                icon={CalendarDays}
              />
              <StatCard
                label="Active Venues"
                value={loading ? '—' : counts.activeVenues}
                icon={Building2}
              />
            </div>

            <div className="grid gap-4 md:grid-cols-3">
              <div className="rounded-2xl border border-navy-800 bg-navy-900/70 p-6">
                <h2 className="text-base font-semibold text-white">User Moderation</h2>
                <p className="mt-1.5 text-sm text-slate-400">
                  Inspect user roles and soft-deactivate accounts when needed.
                </p>
                <Link to="/admin/users" className="mt-4 inline-block">
                  <Button size="sm" variant="secondary">
                    Manage Users
                  </Button>
                </Link>
              </div>

              <div className="rounded-2xl border border-navy-800 bg-navy-900/70 p-6">
                <h2 className="text-base font-semibold text-white">Platform Bookings</h2>
                <p className="mt-1.5 text-sm text-slate-400">
                  Audit confirmed and cancelled bookings across all venues.
                </p>
                <Link to="/admin/bookings" className="mt-4 inline-block">
                  <Button size="sm" variant="secondary">
                    View Bookings
                  </Button>
                </Link>
              </div>

              <div className="rounded-2xl border border-navy-800 bg-navy-900/70 p-6">
                <h2 className="text-base font-semibold text-white">Venue Governance</h2>
                <p className="mt-1.5 text-sm text-slate-400">
                  Deactivate non-compliant venues without erasing historical bookings.
                </p>
                <Link to="/admin/venues" className="mt-4 inline-block">
                  <Button size="sm" variant="secondary">
                    Manage Venues
                  </Button>
                </Link>
              </div>
            </div>
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
