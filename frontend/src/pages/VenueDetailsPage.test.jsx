import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { bookingApi } from '../api/bookingApi';
import { tableApi } from '../api/tableApi';
import { venueApi } from '../api/venueApi';
import { VenueDetailsPage } from '../pages/public/VenueDetailsPage';
import { makeAuthValue, renderWithProviders } from '../test/testUtils';

vi.mock('../api/venueApi', () => ({
  venueApi: { getVenueDetail: vi.fn() },
}));
vi.mock('../api/tableApi', () => ({
  tableApi: { getTableAvailability: vi.fn() },
}));
vi.mock('../api/bookingApi', () => ({
  bookingApi: { createBooking: vi.fn() },
}));

const FUTURE_DAY = '2099-12-20';
const SAMPLE_VENUE = {
  id: 1,
  owner_id: 2,
  name: 'Break Point Billiards',
  address: '100 Feet Road, Indiranagar',
  city: 'Bengaluru',
  open_time: '10:00:00',
  close_time: '23:00:00',
  price_per_hour: '450.00',
  is_active: true,
  tables: [
    { id: 10, venue_id: 1, label: 'Table 1', game_type: '8-ball', is_active: true },
  ],
};

const SAMPLE_SLOTS = {
  table_id: 10,
  venue_id: 1,
  date: FUTURE_DAY,
  timezone: 'Asia/Kolkata',
  slots: [
    {
      start_time: `${FUTURE_DAY}T18:00:00+05:30`,
      end_time: `${FUTURE_DAY}T19:00:00+05:30`,
      available: true,
    },
    {
      start_time: `${FUTURE_DAY}T19:00:00+05:30`,
      end_time: `${FUTURE_DAY}T20:00:00+05:30`,
      available: false,
    },
  ],
};

function renderVenueDetails(authOverrides = {}) {
  return render(
    renderWithProviders(
      <Routes>
        <Route path="/venues/:venueId" element={<VenueDetailsPage />} />
      </Routes>,
      {
        route: '/venues/1',
        authValue: makeAuthValue({
          user: { id: 5, name: 'Kabir', email: 'kabir@test.com', role: 'player' },
          token: 'jwt-token',
          isAuthenticated: true,
          ...authOverrides,
        }),
      }
    )
  );
}

describe('VenueDetailsPage & Booking Flow', () => {
  it('renders venue details, tables, availability grid, and handles booking success', async () => {
    const user = userEvent.setup();
    venueApi.getVenueDetail.mockResolvedValue(SAMPLE_VENUE);
    tableApi.getTableAvailability.mockResolvedValue(SAMPLE_SLOTS);
    bookingApi.createBooking.mockResolvedValue({ id: 99, status: 'confirmed' });

    renderVenueDetails();

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Break Point Billiards' })).toBeInTheDocument();
    });
    expect(screen.getByText('Table 1')).toBeInTheDocument();

    // Available and Booked indicators appear
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /6:00 pm/i })).toBeInTheDocument();
    });
    expect(screen.getAllByText('Booked').length).toBeGreaterThan(0);

    // Click available slot -> opens confirmation modal
    await user.click(screen.getByRole('button', { name: /6:00 pm/i }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText(/confirm table booking/i)).toBeInTheDocument();

    // Confirm booking -> calls POST /bookings and refreshes availability
    await user.click(screen.getByRole('button', { name: /confirm booking/i }));
    await waitFor(() => {
      expect(bookingApi.createBooking).toHaveBeenCalledWith({
        table_id: 10,
        start_time: `${FUTURE_DAY}T18:00:00+05:30`,
      });
    });
    expect(tableApi.getTableAvailability).toHaveBeenCalledTimes(2);
  });

  it('handles HTTP 409 conflict with clear message and refreshes availability', async () => {
    const user = userEvent.setup();
    venueApi.getVenueDetail.mockResolvedValue(SAMPLE_VENUE);
    tableApi.getTableAvailability.mockResolvedValue(SAMPLE_SLOTS);
    bookingApi.createBooking.mockRejectedValue({
      response: { status: 409, data: { detail: 'Slot already booked' } },
    });

    renderVenueDetails();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /6:00 pm/i })).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /6:00 pm/i }));
    await user.click(screen.getByRole('button', { name: /confirm booking/i }));

    await waitFor(() => {
      expect(
        screen.getAllByText('Someone just booked this slot. Please select another time.').length
      ).toBeGreaterThan(0);
    });
    expect(tableApi.getTableAvailability).toHaveBeenCalledTimes(2);
  });
});
