import { render, screen, waitFor } from '@testing-library/react';
import { GoogleOAuthProvider } from '@react-oauth/google';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../App';
import { AuthContext } from '../context/AuthContext';
import { makeAuthValue } from '../test/testUtils';

vi.mock('../api/bookingApi', () => ({
  bookingApi: { getMyBookings: vi.fn().mockResolvedValue([]) },
}));
vi.mock('../api/venueApi', () => ({
  venueApi: {
    listVenues: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, page_size: 10 }),
    listMyVenues: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, page_size: 50 }),
  },
}));
vi.mock('../api/adminApi', () => ({
  adminApi: {
    listUsers: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, page_size: 1 }),
    listBookings: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, page_size: 1 }),
  },
}));

function renderAppAt(route, authValue) {
  return render(
    <GoogleOAuthProvider clientId="test-client-id">
      <MemoryRouter initialEntries={[route]}>
        <AuthContext.Provider value={authValue}>
          <AppRoutes />
        </AuthContext.Provider>
      </MemoryRouter>
    </GoogleOAuthProvider>
  );
}

describe('ProtectedRoute & Role-Based Access', () => {
  it('redirects unauthenticated users from protected routes to login', () => {
    renderAppAt('/dashboard', makeAuthValue({ isAuthenticated: false }));
    expect(screen.getByRole('heading', { name: /sign in to cueslot/i })).toBeInTheDocument();
  });

  it('prevents players from accessing owner and admin routes', async () => {
    const playerAuth = makeAuthValue({
      user: { id: 1, name: 'Player', email: 'p@test.com', role: 'player' },
      token: 'jwt',
      isAuthenticated: true,
    });

    renderAppAt('/admin', playerAuth);
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /welcome back, player/i })).toBeInTheDocument();
    });
  });

  it('allows owner to access owner portal and admin to access admin console', async () => {
    const ownerAuth = makeAuthValue({
      user: { id: 2, name: 'Owner', email: 'o@test.com', role: 'owner' },
      token: 'jwt',
      isAuthenticated: true,
    });
    const { unmount } = renderAppAt('/owner', ownerAuth);
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /owner overview/i })).toBeInTheDocument();
    });
    unmount();

    const adminAuth = makeAuthValue({
      user: { id: 3, name: 'Admin', email: 'a@test.com', role: 'admin' },
      token: 'jwt',
      isAuthenticated: true,
    });
    renderAppAt('/admin', adminAuth);
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /admin overview/i })).toBeInTheDocument();
    });
  });
});
