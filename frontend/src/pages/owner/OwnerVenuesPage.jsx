import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Building2, CalendarClock, Disc, Edit3, PlusCircle } from 'lucide-react';
import { venueApi } from '../../api/venueApi';
import { Button } from '../../components/common/Button';
import { EmptyState } from '../../components/common/EmptyState';
import { ErrorState } from '../../components/common/ErrorState';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { PageHeader } from '../../components/common/PageHeader';
import { useAuth } from '../../hooks/useAuth';
import { DashboardLayout } from '../../layouts/DashboardLayout';
import { extractErrorMessage } from '../../utils/errorUtils';
import { formatCurrency, formatOperatingTime } from '../../utils/formatters';
import { getOwnerSidebarItems } from './ownerNav';

export function OwnerVenuesPage() {
  const { user } = useAuth();
  const [venues, setVenues] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadVenues = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const allActive = await venueApi.listAllActiveVenues();
      const filtered =
        user.role === 'admin'
          ? allActive
          : allActive.filter((v) => v.owner_id === user.id);
      setVenues(filtered);
    } catch (err) {
      setError(extractErrorMessage(err, 'Unable to load venues.'));
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    loadVenues();
  }, [loadVenues]);

  return (
    <DashboardLayout
      sidebarTitle="Owner Portal"
      sidebarItems={getOwnerSidebarItems(venues[0]?.id || null)}
    >
      <div className="space-y-6">
        <PageHeader
          title="My Venues"
          subtitle="Select a venue to edit its details, manage pool tables, or view customer bookings."
          actions={
            <Link to="/owner/venues/new">
              <Button>
                <PlusCircle className="h-4 w-4" aria-hidden="true" />
                Add Venue
              </Button>
            </Link>
          }
        />

        {loading ? (
          <LoadingSpinner label="Loading your venues..." />
        ) : error ? (
          <ErrorState message={error} onRetry={loadVenues} />
        ) : venues.length === 0 ? (
          <EmptyState
            icon={Building2}
            title="You don't have any active venues yet"
            description="Create a venue to add pool tables and start receiving bookings."
            action={
              <Link to="/owner/venues/new">
                <Button>Add New Venue</Button>
              </Link>
            }
          />
        ) : (
          <div className="space-y-4">
            {venues.map((venue) => (
              <div
                key={venue.id}
                className="flex flex-col justify-between gap-4 rounded-2xl border border-navy-800 bg-navy-900/80 p-6 lg:flex-row lg:items-center"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h2 className="text-lg font-semibold text-white">{venue.name}</h2>
                    <span className="rounded-full border border-navy-700 bg-navy-850 px-2.5 py-0.5 text-xs text-slate-300">
                      {venue.city}
                    </span>
                  </div>
                  <p className="text-sm text-slate-400">{venue.address}</p>
                  <p className="text-xs text-slate-300">
                    Hours: {formatOperatingTime(venue.open_time)} –{' '}
                    {formatOperatingTime(venue.close_time)} IST · Rate:{' '}
                    <span className="font-semibold text-felt-400">
                      {formatCurrency(venue.price_per_hour)}/hr
                    </span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <Link to={`/venues/${venue.id}`}>
                    <Button size="sm" variant="ghost">
                      Public View
                    </Button>
                  </Link>
                  <Link to={`/owner/venues/${venue.id}`}>
                    <Button size="sm" variant="secondary">
                      <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                      Edit
                    </Button>
                  </Link>
                  <Link to={`/owner/venues/${venue.id}/tables`}>
                    <Button size="sm" variant="secondary">
                      <Disc className="h-3.5 w-3.5" aria-hidden="true" />
                      Manage Tables
                    </Button>
                  </Link>
                  <Link to={`/owner/venues/${venue.id}/bookings`}>
                    <Button size="sm" variant="primary">
                      <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                      Venue Bookings
                    </Button>
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
