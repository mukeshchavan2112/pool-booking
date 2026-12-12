import { useCallback, useEffect, useRef, useState } from 'react';
import { Building2, Search, ShieldOff, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { adminApi } from '../../api/adminApi';
import { venueApi } from '../../api/venueApi';
import { Button } from '../../components/common/Button';
import { ConfirmationDialog } from '../../components/common/ConfirmationDialog';
import { DataTable } from '../../components/common/DataTable';
import { EmptyState } from '../../components/common/EmptyState';
import { ErrorState } from '../../components/common/ErrorState';
import { Input } from '../../components/common/Input';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { PageHeader } from '../../components/common/PageHeader';
import { Pagination } from '../../components/common/Pagination';
import { StatusBadge } from '../../components/common/StatusBadge';
import { DashboardLayout } from '../../layouts/DashboardLayout';
import { extractErrorMessage, isRequestCanceled } from '../../utils/errorUtils';
import { formatCurrency, formatOperatingTime } from '../../utils/formatters';
import { ADMIN_SIDEBAR_ITEMS } from './adminNav';

const PAGE_SIZE = 10;

export function AdminVenuesPage() {
  const [searchInput, setSearchInput] = useState('');
  const [cityInput, setCityInput] = useState('');
  const [filters, setFilters] = useState({ q: '', city: '' });
  const [page, setPage] = useState(1);

  const [venuesData, setVenuesData] = useState({
    items: [],
    total: 0,
    page: 1,
    page_size: PAGE_SIZE,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [venueToDeactivate, setVenueToDeactivate] = useState(null);
  const [deactivating, setDeactivating] = useState(false);
  const abortRef = useRef(null);

  const loadVenues = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);
    try {
      const data = await venueApi.listVenues(
        {
          q: filters.q,
          city: filters.city,
          page,
          page_size: PAGE_SIZE,
        },
        { signal: controller.signal }
      );
      if (controller.signal.aborted) return;
      setVenuesData(data);
    } catch (err) {
      if (isRequestCanceled(err) || controller.signal.aborted) return;
      setError(extractErrorMessage(err, 'Unable to load active venues.'));
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, [filters, page]);

  useEffect(() => {
    loadVenues();
    return () => abortRef.current?.abort();
  }, [loadVenues]);

  const handleApplyFilters = (event) => {
    event.preventDefault();
    setPage(1);
    setFilters({ q: searchInput.trim(), city: cityInput.trim() });
  };

  const handleClearFilters = () => {
    setSearchInput('');
    setCityInput('');
    setPage(1);
    setFilters({ q: '', city: '' });
  };

  const handleConfirmDeactivate = async () => {
    if (!venueToDeactivate) return;
    setDeactivating(true);
    try {
      await adminApi.deactivateVenue(venueToDeactivate.id);
      toast.success(`Venue "${venueToDeactivate.name}" has been deactivated.`);
      setVenueToDeactivate(null);
      await loadVenues();
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Unable to deactivate venue.'));
    } finally {
      setDeactivating(false);
    }
  };

  const columns = [
    {
      key: 'name',
      header: 'Venue',
      render: (row) => (
        <div>
          <p className="font-medium text-white">{row.name}</p>
          <p className="text-xs text-slate-400">{row.address}</p>
        </div>
      ),
    },
    { key: 'city', header: 'City' },
    {
      key: 'hours',
      header: 'Hours (IST)',
      render: (row) => (
        <span className="text-xs text-slate-300">
          {formatOperatingTime(row.open_time)} – {formatOperatingTime(row.close_time)}
        </span>
      ),
    },
    {
      key: 'price',
      header: 'Rate/hr',
      render: (row) => (
        <span className="font-semibold text-white">
          {formatCurrency(row.price_per_hour)}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => (
        <StatusBadge status={row.is_active ? 'active' : 'inactive'} />
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (row) => (
        <Button
          size="sm"
          variant="danger"
          onClick={() => setVenueToDeactivate(row)}
        >
          <ShieldOff className="h-3.5 w-3.5" aria-hidden="true" />
          Deactivate
        </Button>
      ),
    },
  ];

  return (
    <DashboardLayout sidebarTitle="Admin Console" sidebarItems={ADMIN_SIDEBAR_ITEMS}>
      <div className="space-y-6">
        <PageHeader
          title="Venue Management"
          subtitle="Active venues listed across the platform. Deactivating a venue hides it from discovery and blocks new bookings."
        />

        <form
          onSubmit={handleApplyFilters}
          className="grid gap-4 rounded-2xl border border-navy-800 bg-navy-900/70 p-4 sm:grid-cols-12 sm:items-end"
        >
          <div className="sm:col-span-5">
            <Input
              label="Search venue name"
              placeholder="Venue name..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
          </div>
          <div className="sm:col-span-4">
            <Input
              label="City"
              placeholder="City..."
              value={cityInput}
              onChange={(e) => setCityInput(e.target.value)}
            />
          </div>
          <div className="flex items-center gap-2 sm:col-span-3">
            <Button type="submit" className="flex-1">
              <Search className="h-4 w-4" aria-hidden="true" />
              Filter
            </Button>
            {(filters.q || filters.city) && (
              <Button type="button" variant="secondary" onClick={handleClearFilters}>
                <X className="h-4 w-4" aria-hidden="true" />
                Clear
              </Button>
            )}
          </div>
        </form>

        {loading ? (
          <LoadingSpinner label="Loading active venues..." />
        ) : error ? (
          <ErrorState message={error} onRetry={loadVenues} />
        ) : (
          <>
            <DataTable
              columns={columns}
              rows={venuesData.items}
              getRowKey={(row) => row.id}
              emptyState={
                <EmptyState
                  icon={Building2}
                  title="No active venues found"
                  description="No active venues matched your criteria."
                />
              }
            />
            <Pagination
              page={venuesData.page}
              pageSize={venuesData.page_size}
              total={venuesData.total}
              onPageChange={setPage}
            />
          </>
        )}
      </div>

      <ConfirmationDialog
        isOpen={Boolean(venueToDeactivate)}
        onClose={() => !deactivating && setVenueToDeactivate(null)}
        onConfirm={handleConfirmDeactivate}
        loading={deactivating}
        title="Deactivate Venue"
        message={
          venueToDeactivate
            ? `Deactivate "${venueToDeactivate.name}" in ${venueToDeactivate.city}? It will immediately disappear from public discovery and reject new bookings, while preserving historical records.`
            : ''
        }
        confirmLabel="Deactivate Venue"
      />
    </DashboardLayout>
  );
}
