import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { adminApi } from '../api/adminApi';
import { venueApi } from '../api/venueApi';
import { AdminUsersPage } from '../pages/admin/AdminUsersPage';
import { AdminVenuesPage } from '../pages/admin/AdminVenuesPage';
import { makeAuthValue, renderWithProviders } from '../test/testUtils';

vi.mock('../api/adminApi', () => ({
  adminApi: {
    listUsers: vi.fn(),
    deactivateUser: vi.fn(),
    deactivateVenue: vi.fn(),
  },
}));
vi.mock('../api/venueApi', () => ({
  venueApi: {
    listVenues: vi.fn(),
  },
}));

const ADMIN_AUTH = makeAuthValue({
  user: { id: 1, name: 'Admin Self', email: 'admin@pool.in', role: 'admin' },
  token: 'admin-jwt',
  isAuthenticated: true,
});

describe('AdminPages', () => {
  it('lists users, disables self-deactivation, and confirms deactivation of another user', async () => {
    const user = userEvent.setup();

    adminApi.listUsers
      .mockResolvedValueOnce({
        items: [
          {
            id: 1,
            name: 'Admin Self',
            email: 'admin@pool.in',
            role: 'admin',
            is_active: true,
            created_at: '2026-12-10T10:00:00Z',
          },
          {
            id: 2,
            name: 'Rohan Owner',
            email: 'rohan@pool.in',
            role: 'owner',
            is_active: true,
            created_at: '2026-12-10T10:00:00Z',
          },
        ],
        total: 2,
        page: 1,
        page_size: 10,
      })
      .mockResolvedValueOnce({
        items: [
          {
            id: 1,
            name: 'Admin Self',
            email: 'admin@pool.in',
            role: 'admin',
            is_active: true,
            created_at: '2026-12-10T10:00:00Z',
          },
          {
            id: 2,
            name: 'Rohan Owner',
            email: 'rohan@pool.in',
            role: 'owner',
            is_active: false,
            created_at: '2026-12-10T10:00:00Z',
          },
        ],
        total: 2,
        page: 1,
        page_size: 10,
      });
    adminApi.deactivateUser.mockResolvedValue({ id: 2, is_active: false });

    render(
      renderWithProviders(<AdminUsersPage />, {
        route: '/admin/users',
        authValue: ADMIN_AUTH,
      })
    );

    await waitFor(() => {
      expect(screen.getByText('Rohan Owner')).toBeInTheDocument();
    });

    expect(screen.getByRole('button', { name: /current account/i })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: /^deactivate$/i }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /deactivate user/i }));
    await waitFor(() => {
      expect(adminApi.deactivateUser).toHaveBeenCalledWith(2);
    });
  });

  it('allows admin to deactivate a venue with confirmation', async () => {
    const user = userEvent.setup();
    venueApi.listVenues
      .mockResolvedValueOnce({
        items: [
          {
            id: 10,
            owner_id: 2,
            name: 'Cue Club',
            address: 'MG Road',
            city: 'Bengaluru',
            open_time: '10:00:00',
            close_time: '22:00:00',
            price_per_hour: '450.00',
            is_active: true,
          },
        ],
        total: 1,
        page: 1,
        page_size: 10,
      })
      .mockResolvedValueOnce({
        items: [],
        total: 0,
        page: 1,
        page_size: 10,
      });
    adminApi.deactivateVenue.mockResolvedValue({ id: 10, is_active: false });

    render(
      renderWithProviders(<AdminVenuesPage />, {
        route: '/admin/venues',
        authValue: ADMIN_AUTH,
      })
    );

    await waitFor(() => {
      expect(screen.getByText('Cue Club')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /deactivate/i }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /deactivate venue/i }));
    await waitFor(() => {
      expect(adminApi.deactivateVenue).toHaveBeenCalledWith(10);
    });
  });
});
