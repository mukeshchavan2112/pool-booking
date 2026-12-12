import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import toast from 'react-hot-toast';
import { venueApi } from '../../api/venueApi';
import { Button } from '../../components/common/Button';
import { Input } from '../../components/common/Input';
import { PageHeader } from '../../components/common/PageHeader';
import { Select } from '../../components/common/Select';
import { DashboardLayout } from '../../layouts/DashboardLayout';
import { extractErrorMessage } from '../../utils/errorUtils';
import { WHOLE_HOUR_OPTIONS } from '../../utils/formatters';
import { getOwnerSidebarItems } from './ownerNav';

export function OwnerCreateVenuePage() {
  const navigate = useNavigate();

  const [form, setForm] = useState({
    name: '',
    address: '',
    city: '',
    open_time: '10:00:00',
    close_time: '22:00:00',
    price_per_hour: '450.00',
  });
  const [formError, setFormError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const handleChange = (field) => (event) => {
    setForm((prev) => ({ ...prev, [field]: event.target.value }));
  };

  const validateForm = () => {
    if (!form.name.trim() || !form.address.trim() || !form.city.trim()) {
      return 'Name, address, and city are required.';
    }
    if (form.open_time >= form.close_time) {
      return 'Opening time must be earlier than closing time (overnight hours are not supported).';
    }
    const price = Number.parseFloat(form.price_per_hour);
    if (Number.isNaN(price) || price <= 0 || price > 999999.99) {
      return 'Price per hour must be between 0.01 and 999999.99.';
    }
    return null;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const validationError = validateForm();
    if (validationError) {
      setFormError(validationError);
      return;
    }

    setFormError(null);
    setSubmitting(true);
    try {
      const created = await venueApi.createVenue({
        name: form.name.trim(),
        address: form.address.trim(),
        city: form.city.trim(),
        open_time: form.open_time,
        close_time: form.close_time,
        price_per_hour: Number.parseFloat(form.price_per_hour).toFixed(2),
      });
      toast.success(`Venue "${created.name}" created! Add pool tables next.`);
      navigate(`/owner/venues/${created.id}/tables`);
    } catch (err) {
      const msg = extractErrorMessage(err, 'Failed to create venue.');
      setFormError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <DashboardLayout sidebarTitle="Owner Portal" sidebarItems={getOwnerSidebarItems()}>
      <div className="space-y-6">
        <Link
          to="/owner/venues"
          className="inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-felt-300"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to My Venues
        </Link>

        <PageHeader
          title="Add New Venue"
          subtitle="Operating hours use whole-hour boundaries in Asia/Kolkata local time without crossing midnight."
        />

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
            placeholder="e.g. Break Point Billiards"
            value={form.name}
            onChange={handleChange('name')}
            maxLength={150}
            required
          />

          <Input
            label="Address"
            placeholder="e.g. 100 Feet Road, Indiranagar"
            value={form.address}
            onChange={handleChange('address')}
            maxLength={300}
            required
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="City"
              placeholder="e.g. Bengaluru"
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
              placeholder="500.00"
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

          <div className="flex items-center justify-end gap-3 border-t border-navy-800 pt-4">
            <Link to="/owner/venues">
              <Button variant="secondary">Cancel</Button>
            </Link>
            <Button type="submit" loading={submitting}>
              Create Venue
            </Button>
          </div>
        </form>
      </div>
    </DashboardLayout>
  );
}
