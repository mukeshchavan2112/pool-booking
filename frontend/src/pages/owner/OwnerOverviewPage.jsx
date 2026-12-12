import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Building2, CalendarClock, Disc, IndianRupee, MapPin, PlusCircle } from 'lucide-react';
import { venueApi } from '../../api/venueApi';
import { Button } from '../../components/common/Button';
import { EmptyState } from '../../components/common/EmptyState';
import { ErrorState } from '../../components/common/ErrorState';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { PageHeader } from '../../components/common/PageHeader';
import { StatusBadge } from '../../components/common/StatusBadge';
import { StatCard } from '../../components/dashboard/StatCard';
import { useAuth } from '../../hooks/useAuth';
import { DashboardLayout } from '../../layouts/DashboardLayout';
import { extractErrorMessage, isRequestCanceled } from '../../utils/errorUtils';
import { formatCurrency, formatOperatingTime } from '../../utils/formatters';
import { getOwnerSidebarItems } from './ownerNav';

export function OwnerOverviewPage() {
  const { user } = useAuth();
  const [myVenues, setMyVenues] = useState([]);
  const [totalOwned, setTotalOwned] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const abortRef = useRef(null);

  const loadOwnerVenues = useCallback(async () => {
    if (!user) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);
    try {
      const data = await venueApi.listMyVenues(
        { page: 1, page_size: 50 },
        { signal: controller.signal }
      );
      if (controller.signal.aborted) return;
      setMyVenues(data.items || []);
      setTotalOwned(data.total ?? (data.items ? data.items.length : 0));
    } catch (err) {
      if (isRequestCanceled(err) || controller.signal.aborted) return;
      setError(extractErrorMessage(err, 'Unable to load your venues.'));
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, [user]);

  useEffect(() => {
    loadOwnerVenues();
    return () => abortRef.current?.abort();
  }, [loadOwnerVenues]);

  const activeVenues = myVenues.filter((v) => v.is_active);
  const uniqueCities = new Set(myVenues.map((v) => v.city.trim().toLowerCase())).size;
  const averageRate =
    myVenues.length > 0
      ? myVenues.reduce((sum, v) => sum + Number.parseFloat(v.price_per_hour || 0), 0) /
        myVenues.length
      : 0;

  return (
    <DashboardLayout
      sidebarTitle="Owner Portal"
      sidebarItems={getOwnerSidebarItems(myVenues[0]?.id || null)}
    >
      <div className="space-y-8">
        <PageHeader
          title="Owner Overview"
          subtitle="Manage your active pool venues, table inventory, and incoming reservations."
          actions={
            <Link to="/owner/venues/new">
              <Button>
                <PlusCircle className="h-4 w-4" aria-hidden="true" />
                Add Venue
              </Button>
            </Link>
          }
        />

        <div className="grid gap-4 sm:grid-cols-3">
          <StatCard
            label="Venues Owned"
            value={loading ? '—' : totalOwned}
            helperText={loading ? null : `${activeVenues.length} active shown`}
            icon={Building2}
          />
          <StatCard
            label="Cities Covered"
            value={loading ? '—' : uniqueCities}
            icon={MapPin}
          />
          <StatCard
            label="Avg. Hourly Rate"
            value={loading ? '—' : formatCurrency(averageRate)}
            icon={IndianRupee}
          />
        </div>

        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-white">Your Venues</h2>
            <Link
              to="/owner/venues"
              className="text-sm font-medium text-felt-400 hover:text-felt-300"
            >
              Manage all
            </Link>
          </div>

          {loading ? (
            <LoadingSpinner label="Loading your venues..." />
          ) : error ? (
            <ErrorState message={error} onRetry={loadOwnerVenues} />
          ) : myVenues.length === 0 ? (
            <EmptyState
              icon={Building2}
              title="No active venues registered"
              description="Create your first pool venue to start adding tables and accepting bookings."
              action={
                <Link to="/owner/venues/new">
                  <Button>Create First Venue</Button>
                </Link>
              }
            />
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {myVenues.map((venue) => (
                <div
                  key={venue.id}
                  className="flex flex-col justify-between rounded-2xl border border-navy-800 bg-navy-900/80 p-5"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-semibold text-white">{venue.name}</h3>
                        <StatusBadge status={venue.is_active ? 'active' : 'inactive'} />
                      </div>
                      <span className="rounded-full border border-navy-700 bg-navy-850 px-2.5 py-0.5 text-xs text-slate-300">
                        {venue.city}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs text-slate-400">{venue.address}</p>
                    <p className="mt-3 text-xs text-slate-300">
                      {formatOperatingTime(venue.open_time)} – {formatOperatingTime(venue.close_time)} IST ·{' '}
                      <span className="font-semibold text-felt-400">
                        {formatCurrency(venue.price_per_hour)}/hr
                      </span>
                    </p>
                  </div>

                  <div className="mt-4 flex flex-wrap gap-2 border-t border-navy-800 pt-4">
                    <Link to={`/owner/venues/${venue.id}`}>
                      <Button size="sm" variant="secondary">
                        Edit Venue
                      </Button>
                    </Link>
                    <Link to={`/owner/venues/${venue.id}/tables`}>
                      <Button size="sm" variant="secondary">
                        <Disc className="h-3.5 w-3.5" aria-hidden="true" />
                        Tables
                      </Button>
                    </Link>
                    <Link to={`/owner/venues/${venue.id}/bookings`}>
                      <Button size="sm" variant="secondary">
                        <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                        Bookings
                      </Button>
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </DashboardLayout>
  );
}
