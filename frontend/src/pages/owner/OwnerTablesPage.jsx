import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Disc, Plus } from 'lucide-react';
import toast from 'react-hot-toast';
import { tableApi } from '../../api/tableApi';
import { venueApi } from '../../api/venueApi';
import { Button } from '../../components/common/Button';
import { ConfirmationDialog } from '../../components/common/ConfirmationDialog';
import { EmptyState } from '../../components/common/EmptyState';
import { ErrorState } from '../../components/common/ErrorState';
import { Input } from '../../components/common/Input';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { PageHeader } from '../../components/common/PageHeader';
import { Select } from '../../components/common/Select';
import { TableCard } from '../../components/venues/TableCard';
import { DashboardLayout } from '../../layouts/DashboardLayout';
import { extractErrorMessage, isRequestCanceled } from '../../utils/errorUtils';
import { GAME_TYPE_OPTIONS } from '../../utils/formatters';
import { getOwnerSidebarItems } from './ownerNav';

export function OwnerTablesPage() {
  const { venueId } = useParams();

  const [venue, setVenue] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [label, setLabel] = useState('');
  const [gameType, setGameType] = useState('8-ball');
  const [formError, setFormError] = useState(null);
  const [adding, setAdding] = useState(false);

  const [tableToDeactivate, setTableToDeactivate] = useState(null);
  const [deactivating, setDeactivating] = useState(false);
  const abortRef = useRef(null);

  const loadVenue = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);
    try {
      const data = await venueApi.getMyVenueDetail(venueId, { signal: controller.signal });
      if (controller.signal.aborted) return;
      setVenue(data);
    } catch (err) {
      if (isRequestCanceled(err) || controller.signal.aborted) return;
      setError(extractErrorMessage(err, 'Unable to load venue tables.'));
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, [venueId]);

  useEffect(() => {
    loadVenue();
    return () => abortRef.current?.abort();
  }, [loadVenue]);

  const handleAddTable = async (event) => {
    event.preventDefault();
    if (!label.trim()) {
      setFormError('Table label is required.');
      return;
    }

    setFormError(null);
    setAdding(true);
    try {
      const created = await venueApi.addPoolTable(venueId, {
        label: label.trim(),
        game_type: gameType,
      });
      toast.success(`Added table "${created.label}".`);
      setLabel('');
      await loadVenue();
    } catch (err) {
      const msg = extractErrorMessage(err, 'Failed to add table.');
      setFormError(msg);
      toast.error(msg);
    } finally {
      setAdding(false);
    }
  };

  const handleConfirmDeactivate = async () => {
    if (!tableToDeactivate) return;
    setDeactivating(true);
    try {
      await tableApi.deactivateTable(tableToDeactivate.id);
      toast.success(`Table "${tableToDeactivate.label}" has been deactivated.`);
      setTableToDeactivate(null);
      await loadVenue();
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to deactivate table.'));
    } finally {
      setDeactivating(false);
    }
  };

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
          title={venue ? `Manage Tables — ${venue.name}` : 'Manage Tables'}
          subtitle="Add new pool tables or soft-deactivate existing ones without deleting historical bookings."
        />

        {loading ? (
          <LoadingSpinner label="Loading tables..." />
        ) : error ? (
          <ErrorState message={error} onRetry={loadVenue} />
        ) : (
          <div className="grid gap-8 lg:grid-cols-12">
            {/* Add Table Form */}
            <section className="lg:col-span-5">
              <form
                onSubmit={handleAddTable}
                className="space-y-4 rounded-2xl border border-navy-800 bg-navy-900/80 p-6"
              >
                <h2 className="text-base font-semibold text-white">Add Pool Table</h2>

                {venue && !venue.is_active && (
                  <div
                    role="alert"
                    className="rounded-xl border border-amber-500/40 bg-amber-950/30 p-3 text-xs text-amber-200"
                  >
                    This venue is currently inactive. New tables cannot be added to an inactive venue.
                  </div>
                )}

                {formError && (
                  <div
                    role="alert"
                    className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-200"
                  >
                    {formError}
                  </div>
                )}

                <Input
                  label="Table Label"
                  placeholder="e.g. Table 3 or Snooker VIP"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  maxLength={50}
                  required
                />

                <Select
                  label="Game Type"
                  options={GAME_TYPE_OPTIONS}
                  value={gameType}
                  onChange={(e) => setGameType(e.target.value)}
                />

                <Button
                  type="submit"
                  loading={adding}
                  disabled={Boolean(venue && !venue.is_active)}
                  className="w-full"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Add Table
                </Button>
              </form>
            </section>

            {/* Active Tables List */}
            <section className="space-y-4 lg:col-span-7">
              <h2 className="text-base font-semibold text-white">
                Active Tables ({venue?.tables?.length || 0})
              </h2>

              {!venue?.tables || venue.tables.length === 0 ? (
                <EmptyState
                  icon={Disc}
                  title="No active tables"
                  description="Add a pool table using the form to make slots bookable at this venue."
                />
              ) : (
                <div className="space-y-3">
                  {venue.tables.map((table) => (
                    <TableCard
                      key={table.id}
                      table={table}
                      onDeactivate={setTableToDeactivate}
                      deactivating={
                        deactivating && tableToDeactivate?.id === table.id
                      }
                    />
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </div>

      <ConfirmationDialog
        isOpen={Boolean(tableToDeactivate)}
        onClose={() => !deactivating && setTableToDeactivate(null)}
        onConfirm={handleConfirmDeactivate}
        loading={deactivating}
        title="Deactivate Pool Table"
        message={
          tableToDeactivate
            ? `Deactivate "${tableToDeactivate.label}"? Existing bookings will remain intact, but new bookings for this table will be prevented.`
            : ''
        }
        confirmLabel="Deactivate Table"
      />
    </DashboardLayout>
  );
}
