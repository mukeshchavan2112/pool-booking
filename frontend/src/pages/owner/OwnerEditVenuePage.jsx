import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, CalendarClock, Disc } from 'lucide-react';
import toast from 'react-hot-toast';
import { venueApi } from '../../api/venueApi';
import { Button } from '../../components/common/Button';
import { ErrorState } from '../../components/common/ErrorState';
import { Input } from '../../components/common/Input';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { PageHeader } from '../../components/common/PageHeader';
import { Select } from '../../components/common/Select';
import { DashboardLayout } from '../../layouts/DashboardLayout';
import { extractErrorMessage, isRequestCanceled } from '../../utils/errorUtils';
import { WHOLE_HOUR_OPTIONS } from '../../utils/formatters';
import { getOwnerSidebarItems } from './ownerNav';

export function OwnerEditVenuePage() {
  const { venueId } = useParams();

  const [form, setForm] = useState({
    name: '',
    address: '',
    city: '',
    open_time: '10:00:00',
    close_time: '22:00:00',
    price_per_hour: '',
  });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const abortRef = useRef(null);

  const loadVenue = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setLoadError(null);
    try {
      const venue = await venueApi.getMyVenueDetail(venueId, { signal: controller.signal });
      if (controller.signal.aborted) return;
      setForm({
        name: venue.name || '',
        address: venue.address || '',
        city: venue.city || '',
        open_time: venue.open_time?.length === 5 ? `${venue.open_time}:00` : venue.open_time,
        close_time: venue.close_time?.length === 5 ? `${venue.close_time}:00` : venue.close_time,
        price_per_hour: String(venue.price_per_hour ?? ''),
      });
    } catch (err) {
      if (isRequestCanceled(err) || controller.signal.aborted) return;
      setLoadError(extractErrorMessage(err, 'Failed to load venue details.'));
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

  const handleChange = (field) => (event) => {
    setForm((prev) => ({ ...prev, [field]: event.target.value }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!form.name.trim() || !form.address.trim() || !form.city.trim()) {
      setFormError('Name, address, and city are required.');
      return;
    }
    if (form.open_time >= form.close_time) {
      setFormError('Opening time must be earlier than closing time.');
      return;
    }
    const price = Number.parseFloat(form.price_per_hour);
    if (Number.isNaN(price) || price <= 0 || price > 999999.99) {
      setFormError('Price per hour must be between 0.01 and 999999.99.');
      return;
    }

    setFormError(null);
    setSaving(true);
    try {
      await venueApi.updateVenue(venueId, {
        name: form.name.trim(),
        address: form.address.trim(),
        city: form.city.trim(),
        open_time: form.open_time,
        close_time: form.close_time,
        price_per_hour: price.toFixed(2),
      });
      toast.success('Venue updated successfully!');
    } catch (err) {
      const msg = extractErrorMessage(err, 'Failed to update venue.');
      setFormError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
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
          title="Edit Venue Details"
          subtitle="Updates to hourly pricing only apply to future bookings; historical booking snapshots stay intact."
          actions={
            <>
              <Link to={`/owner/venues/${venueId}/tables`}>
                <Button size="sm" variant="secondary">
                  <Disc className="h-4 w-4" aria-hidden="true" />
                  Manage Tables
                </Button>
              </Link>
              <Link to={`/owner/venues/${venueId}/bookings`}>
                <Button size="sm" variant="secondary">
                  <CalendarClock className="h-4 w-4" aria-hidden="true" />
                  Venue Bookings
                </Button>
              </Link>
            </>
          }
        />

        {loading ? (
          <LoadingSpinner label="Loading venue settings..." />
        ) : loadError ? (
          <ErrorState message={loadError} onRetry={loadVenue} />
        ) : (
          <form
            onSubmit={handleSubmit}
            className="max-w-2xl space-y-5 rounded-2xl border border-navy-800 bg-navy-900/80 p-6"
          >
            {formError && (
              <div
                role="alert"
                className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-3.5 text-sm text-rose-200"
              >
                {formError}
              </div>
            )}

            <Input
              label="Venue Name"
              value={form.name}
              onChange={handleChange('name')}
              maxLength={150}
              required
            />

            <Input
              label="Address"
              value={form.address}
              onChange={handleChange('address')}
              maxLength={300}
              required
            />

            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="City"
                value={form.city}
                onChange={handleChange('city')}
                maxLength={80}
                required
              />

              <Input
                label="Price per Hour (INR)"
                type="number"
                step="0.01"
                min="0.01"
                max="999999.99"
                value={form.price_per_hour}
                onChange={handleChange('price_per_hour')}
                required
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Select
                label="Opening Time (IST)"
                options={WHOLE_HOUR_OPTIONS}
                value={form.open_time}
                onChange={handleChange('open_time')}
              />

              <Select
                label="Closing Time (IST)"
                options={WHOLE_HOUR_OPTIONS}
                value={form.close_time}
                onChange={handleChange('close_time')}
              />
            </div>

            <div className="flex justify-end border-t border-navy-800 pt-4">
              <Button type="submit" loading={saving}>
                Save Changes
              </Button>
            </div>
          </form>
        )}
      </div>
    </DashboardLayout>
  );
}
