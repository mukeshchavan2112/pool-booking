import { useCallback, useEffect, useRef, useState } from 'react';
import { MapPin, Search, X } from 'lucide-react';
import { venueApi } from '../../api/venueApi';
import { Button } from '../../components/common/Button';
import { EmptyState } from '../../components/common/EmptyState';
import { ErrorState } from '../../components/common/ErrorState';
import { Input } from '../../components/common/Input';
import { PageHeader } from '../../components/common/PageHeader';
import { Pagination } from '../../components/common/Pagination';
import { SkeletonList } from '../../components/common/SkeletonLoader';
import { VenueCard } from '../../components/venues/VenueCard';
import { PublicLayout } from '../../layouts/PublicLayout';
import { extractErrorMessage, isRequestCanceled } from '../../utils/errorUtils';

const PAGE_SIZE = 9;

export function VenuesPage() {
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
  const abortRef = useRef(null);

  const fetchVenues = useCallback(async () => {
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
      setError(extractErrorMessage(err, 'Failed to load venues.'));
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, [filters, page]);

  useEffect(() => {
    fetchVenues();
    return () => abortRef.current?.abort();
  }, [fetchVenues]);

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

  const hasActiveFilters = Boolean(filters.q || filters.city);

  return (
    <PublicLayout>
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <PageHeader
          title="Discover Pool Venues"
          subtitle="Browse active pool halls and snooker clubs, inspect tables, and reserve one-hour slots."
        />

        {/* Search & City Filters */}
        <form
          onSubmit={handleApplyFilters}
          className="mt-6 grid gap-4 rounded-2xl border border-navy-800 bg-navy-900/70 p-4 sm:grid-cols-12 sm:items-end"
        >
          <div className="sm:col-span-5">
            <Input
              label="Search by venue name"
              placeholder="e.g. Break Point Billiards"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
          </div>

          <div className="sm:col-span-4">
            <Input
              label="Filter by city"
              placeholder="e.g. Bengaluru, Mumbai"
              value={cityInput}
              onChange={(e) => setCityInput(e.target.value)}
            />
          </div>

          <div className="flex items-center gap-2 sm:col-span-3">
            <Button type="submit" className="flex-1">
              <Search className="h-4 w-4" aria-hidden="true" />
              Search
            </Button>
            {(hasActiveFilters || searchInput || cityInput) && (
              <Button
                type="button"
                variant="secondary"
                onClick={handleClearFilters}
                aria-label="Clear filters"
              >
                <X className="h-4 w-4" aria-hidden="true" />
                Clear
              </Button>
            )}
          </div>
        </form>

        {/* Results */}
        <div className="mt-8 space-y-8">
          {loading ? (
            <SkeletonList count={6} />
          ) : error ? (
            <ErrorState
              title="Could not load venues"
              message={error}
              onRetry={fetchVenues}
            />
          ) : venuesData.items.length === 0 ? (
            <EmptyState
              icon={MapPin}
              title="No matching venues found"
              description={
                hasActiveFilters
                  ? 'Try adjusting your venue search term or clearing the city filter.'
                  : 'There are currently no active venues listed on the platform.'
              }
              action={
                hasActiveFilters ? (
                  <Button variant="secondary" onClick={handleClearFilters}>
                    Clear Search & Filters
                  </Button>
                ) : null
              }
            />
          ) : (
            <>
              <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {venuesData.items.map((venue) => (
                  <VenueCard key={venue.id} venue={venue} />
                ))}
              </div>

              <Pagination
                page={venuesData.page}
                pageSize={venuesData.page_size}
                total={venuesData.total}
                onPageChange={setPage}
              />
            </>
          )}
        </div>
      </div>
    </PublicLayout>
  );
}
