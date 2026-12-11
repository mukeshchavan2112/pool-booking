import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { bookingApi } from '../api/bookingApi';
import { MyBookingsPage } from '../pages/player/MyBookingsPage';
import { makeAuthValue, renderWithProviders } from '../test/testUtils';

vi.mock('../api/bookingApi', () => ({
  bookingApi: {
    getMyBookings: vi.fn(),
    cancelBooking: vi.fn(),
  },
}));

describe('MyBookingsPage', () => {
  it('renders bookings and cancels an eligible confirmed booking after confirmation', async () => {
    const user = userEvent.setup();
    const futureStart = new Date(Date.now() + 5 * 60 * 60 * 1000).toISOString();
    const futureEnd = new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString();

    bookingApi.getMyBookings
      .mockResolvedValueOnce([
        {
          id: 42,
          user_id: 5,
          table_id: 1,
          venue_id: 1,
          venue_name: 'Break Point Billiards',
          table_label: 'Table 1',
          game_type: '8-ball',
          start_time: futureStart,
          end_time: futureEnd,
          price_at_booking: '450.00',
          status: 'confirmed',
          created_at: new Date().toISOString(),
          cancelled_at: null,
        },
      ])
      .mockResolvedValueOnce([
        {
          id: 42,
          user_id: 5,
          table_id: 1,
          venue_id: 1,
          venue_name: 'Break Point Billiards',
          table_label: 'Table 1',
          game_type: '8-ball',
          start_time: futureStart,
          end_time: futureEnd,
          price_at_booking: '450.00',
          status: 'cancelled',
          created_at: new Date().toISOString(),
          cancelled_at: new Date().toISOString(),
        },
      ]);
    bookingApi.cancelBooking.mockResolvedValue({ id: 42, status: 'cancelled' });

    render(
      renderWithProviders(<MyBookingsPage />, {
        route: '/dashboard/bookings',
        authValue: makeAuthValue({
          user: { id: 5, name: 'Kabir', email: 'kabir@test.com', role: 'player' },
          token: 'jwt-token',
          isAuthenticated: true,
        }),
      })
    );

    await waitFor(() => {
      expect(screen.getByText('Break Point Billiards')).toBeInTheDocument();
    });
    expect(screen.getByText('Confirmed')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /cancel booking/i }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /yes, cancel booking/i }));
    await waitFor(() => {
      expect(bookingApi.cancelBooking).toHaveBeenCalledWith(42);
    });
    await waitFor(() => {
      expect(screen.getByText('Cancelled')).toBeInTheDocument();
    });
  });
});
