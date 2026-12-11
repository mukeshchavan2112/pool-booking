import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { authApi } from '../api/authApi';
import { bookingApi } from '../api/bookingApi';
import { PlayerDashboardPage } from '../pages/player/PlayerDashboardPage';
import { makeAuthValue, renderWithProviders } from '../test/testUtils';

vi.mock('../api/authApi', () => ({
  authApi: { becomeOwner: vi.fn() },
}));
vi.mock('../api/bookingApi', () => ({
  bookingApi: { getMyBookings: vi.fn(), cancelBooking: vi.fn() },
}));

describe('PlayerDashboardPage become-owner flow', () => {
  it('explains become-owner, confirms intention, calls endpoint, and refreshes user', async () => {
    const user = userEvent.setup();
    const refreshUser = vi.fn().mockResolvedValue({
      id: 1,
      name: 'Kabir',
      email: 'kabir@test.com',
      role: 'owner',
    });

    bookingApi.getMyBookings.mockResolvedValue([]);
    authApi.becomeOwner.mockResolvedValue({
      id: 1,
      name: 'Kabir',
      email: 'kabir@test.com',
      role: 'owner',
    });

    render(
      renderWithProviders(<PlayerDashboardPage />, {
        route: '/dashboard',
        authValue: makeAuthValue({
          user: { id: 1, name: 'Kabir', email: 'kabir@test.com', role: 'player' },
          token: 'jwt',
          isAuthenticated: true,
          refreshUser,
        }),
      })
    );

    await user.click(screen.getByRole('button', { name: /become a venue owner/i }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /confirm upgrade/i }));
    await waitFor(() => {
      expect(authApi.becomeOwner).toHaveBeenCalledTimes(1);
    });
    expect(refreshUser).toHaveBeenCalledTimes(1);
  });
});
