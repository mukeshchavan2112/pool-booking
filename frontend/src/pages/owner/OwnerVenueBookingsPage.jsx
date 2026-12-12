import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, CalendarClock, X } from 'lucide-react';
import { venueApi } from '../../api/venueApi';
import { Button } from '../../components/common/Button';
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
import {
  formatBookingDate,
  formatCurrency,
  formatGameType,
  formatSlotTime,
} from '../../utils/formatters';
import { getOwnerSidebarItems } from './ownerNav';

const PAGE_SIZE = 10;

export function OwnerVenueBookingsPage() {
  const { venueId } = useParams();

  const [venueName, setVenueName] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [page, setPage] = useState(1);

  const [bookingsData, setBookingsData] = useState({
    items: [],
    total: 0,
    page: 1,
    page_size: PAGE_SIZE,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const bookingsAbortRef = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    venueApi
      .getMyVenueDetail(venueId, { signal: controller.signal })
      .then((v) => {
        if (!controller.signal.aborted) setVenueName(v.name);
      })
      .catch(() => {});
    return () => {
      controller.abort();
    };
  }, [venueId]);

  const loadBookings = useCallback(async () => {
    bookingsAbortRef.current?.abort();
    const controller = new AbortController();
    bookingsAbortRef.current = controller;

    setLoading(true);
    setError(null);
    try {
      const data = await venueApi.getVenueBookings(
        venueId,
        {
          date: dateFilter || undefined,
          page,
          page_size: PAGE_SIZE,
        },
        { signal: controller.signal }
      );
      if (controller.signal.aborted) return;
      setBookingsData(data);
    } catch (err) {
      if (isRequestCanceled(err) || controller.signal.aborted) return;
      setError(extractErrorMessage(err, 'Unable to load venue bookings.'));
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, [venueId, dateFilter, page]);

  useEffect(() => {
    loadBookings();
    return () => bookingsAbortRef.current?.abort();
  }, [loadBookings]);

  const columns = [
    { key: 'id', header: 'ID', render: (row) => `#${row.id}` },
    {
      key: 'player',
      header: 'Player',
      render: (row) => (
        <div>
          <p className="font-medium text-white">{row.player_name}</p>
          <p className="text-xs text-slate-400">{row.player_email}</p>
        </div>
      ),
    },
    {
      key: 'table',
      header: 'Table',
      render: (row) => (
        <div>
          <p className="font-medium text-slate-200">{row.table_label}</p>
          <p className="text-xs text-slate-400">{formatGameType(row.game_type)}</p>
        </div>
      ),
    },
    {
      key: 'slot',
      header: 'Date & Time (IST)',
      render: (row) => (
        <div>
          <p className="text-slate-200">{formatBookingDate(row.start_time)}</p>
          <p className="text-xs text-slate-400">
            {formatSlotTime(row.start_time)} – {formatSlotTime(row.end_time)}
          </p>
        </div>
      ),
    },
    {
      key: 'price',
      header: 'Price',
      render: (row) => (
        <span className="font-semibold text-white">
          {formatCurrency(row.price_at_booking)}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => <StatusBadge status={row.status} />,
    },
  ];

  return (
    <DashboardLayout
      sidebarTitle="Owner Portal"
      sidebarItems={getOwnerSidebarItems(venueId)}
    >
      <div className="space-y-6">
        <Link
          to="/owner/venues"
          className="inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-felt-300"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to My Venues
        </Link>

        <PageHeader
          title={venueName ? `Bookings — ${venueName}` : 'Venue Bookings'}
          subtitle="Filter reservations by Asia/Kolkata calendar date."
        />

        <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-navy-800 bg-navy-900/70 p-4">
          <div className="w-full sm:w-56">
            <Input
              type="date"
              label="Filter by local date (IST)"
              value={dateFilter}
              onChange={(e) => {
                setPage(1);
                setDateFilter(e.target.value);
              }}
            />
          </div>
          {dateFilter && (
            <Button
              variant="secondary"
              size="md"
              onClick={() => {
                setPage(1);
                setDateFilter('');
              }}
            >
              <X className="h-4 w-4" aria-hidden="true" />
              Clear Date
            </Button>
          )}
        </div>

        {loading ? (
          <LoadingSpinner label="Loading venue bookings..." />
        ) : error ? (
          <ErrorState message={error} onRetry={loadBookings} />
        ) : (
          <>
            <DataTable
              columns={columns}
              rows={bookingsData.items}
              getRowKey={(row) => row.id}
              emptyState={
                <EmptyState
                  icon={CalendarClock}
                  title="No bookings found"
                  description={
                    dateFilter
                      ? 'No bookings match the selected Asia/Kolkata date.'
                      : 'This venue has not received any bookings yet.'
                  }
                />
              }
            />
            <Pagination
              page={bookingsData.page}
              pageSize={bookingsData.page_size}
              total={bookingsData.total}
              onPageChange={setPage}
            />
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
