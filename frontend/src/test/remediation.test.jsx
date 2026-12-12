import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { GoogleOAuthProvider } from '@react-oauth/google';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { tableApi } from '../api/tableApi';
import { venueApi } from '../api/venueApi';
import { ErrorBoundary } from '../components/common/ErrorBoundary';
import { Modal } from '../components/common/Modal';
import { Sidebar } from '../components/layout/Sidebar';
import { AuthContext } from '../context/AuthContext';
import { LoginPage } from '../pages/auth/LoginPage';
import { OwnerCreateVenuePage } from '../pages/owner/OwnerCreateVenuePage';
import { OwnerOverviewPage } from '../pages/owner/OwnerOverviewPage';
import { OwnerVenuesPage } from '../pages/owner/OwnerVenuesPage';
import { getOwnerSidebarItems } from '../pages/owner/ownerNav';
import { VenueDetailsPage } from '../pages/public/VenueDetailsPage';
import { makeAuthValue, renderWithProviders } from './testUtils';

vi.mock('../api/venueApi', () => ({
  venueApi: {
    getVenueDetail: vi.fn(),
    listMyVenues: vi.fn(),
    createVenue: vi.fn(),
  },
}));
vi.mock('../api/tableApi', () => ({
  tableApi: {
    getTableAvailability: vi.fn(),
  },
}));

describe('Remediation Regression Tests', () => {
  it('ignores superseded availability responses when switching tables rapidly', async () => {
    const user = userEvent.setup();
    const futureDay = '2099-12-20';

    venueApi.getVenueDetail.mockResolvedValue({
      id: 1,
      owner_id: 2,
      name: 'Break Point',
      address: '100 Feet Road',
      city: 'Bengaluru',
      open_time: '10:00:00',
      close_time: '22:00:00',
      price_per_hour: '450.00',
      is_active: true,
      tables: [
        { id: 10, venue_id: 1, label: 'Table A', game_type: '8-ball', is_active: true },
        { id: 20, venue_id: 1, label: 'Table B', game_type: '9-ball', is_active: true },
      ],
    });

    let resolveTableA;
    const tableAPromise = new Promise((resolve) => {
      resolveTableA = resolve;
    });

    tableApi.getTableAvailability
      .mockImplementationOnce(() => tableAPromise)
      .mockResolvedValueOnce({
        table_id: 20,
        venue_id: 1,
        date: futureDay,
        timezone: 'Asia/Kolkata',
        slots: [
          {
            start_time: `${futureDay}T15:00:00+05:30`,
            end_time: `${futureDay}T16:00:00+05:30`,
            available: true,
          },
        ],
      });

    render(
      renderWithProviders(
        <Routes>
          <Route path="/venues/:venueId" element={<VenueDetailsPage />} />
        </Routes>,
        { route: '/venues/1' }
      )
    );

    await waitFor(() => {
      expect(screen.getByText('Table B')).toBeInTheDocument();
    });

    // Switch to Table B while Table A request is still pending
    await user.click(screen.getByRole('button', { name: /check slots/i }));

    await waitFor(() => {
      expect(screen.getByText(/3:00 pm/i)).toBeInTheDocument();
    });

    // Now resolve the older Table A request with a different slot (11:00 AM - 12:00 PM)
    await act(async () => {
      resolveTableA({
        table_id: 10,
        venue_id: 1,
        date: futureDay,
        timezone: 'Asia/Kolkata',
        slots: [
          {
            start_time: `${futureDay}T11:00:00+05:30`,
            end_time: `${futureDay}T12:00:00+05:30`,
            available: true,
          },
        ],
      });
    });

    expect(screen.getByText(/3:00 pm/i)).toBeInTheDocument();
    expect(screen.queryByText(/11:00 am/i)).not.toBeInTheDocument();
  });

  it('uses paginated owner-scoped venues (including inactive) consistently for owner and admin', async () => {
    const adminAuth = makeAuthValue({
      user: { id: 9, name: 'Admin User', email: 'admin@test.com', role: 'admin' },
      token: 'admin-jwt',
      isAuthenticated: true,
    });

    const ownedResponse = {
      items: [
        {
          id: 1,
          owner_id: 9,
          name: 'Active Owned Club',
          address: 'Street 1',
          city: 'Bengaluru',
          open_time: '10:00:00',
          close_time: '22:00:00',
          price_per_hour: '500.00',
          is_active: true,
        },
        {
          id: 2,
          owner_id: 9,
          name: 'Paused Owned Club',
          address: 'Street 2',
          city: 'Mumbai',
          open_time: '10:00:00',
          close_time: '22:00:00',
          price_per_hour: '600.00',
          is_active: false,
        },
      ],
      total: 2,
      page: 1,
      page_size: 10,
    };
    venueApi.listMyVenues.mockResolvedValue(ownedResponse);

    const { unmount } = render(
      renderWithProviders(<OwnerOverviewPage />, {
        route: '/owner',
        authValue: adminAuth,
      })
    );

    await waitFor(() => {
      expect(screen.getByText('Active Owned Club')).toBeInTheDocument();
      expect(screen.getByText('Paused Owned Club')).toBeInTheDocument();
    });
    unmount();

    render(
      renderWithProviders(<OwnerVenuesPage />, {
        route: '/owner/venues',
        authValue: adminAuth,
      })
    );

    await waitFor(() => {
      expect(screen.getByText('Active Owned Club')).toBeInTheDocument();
      expect(screen.getByText('Paused Owned Club')).toBeInTheDocument();
    });
    // Inactive venue omits Public View link
    expect(screen.getAllByRole('button', { name: /public view/i })).toHaveLength(1);
  });

  it('disables Manage Tables and Venue Bookings in owner sidebar when no venue is selected', () => {
    render(
      renderWithProviders(
        <Sidebar title="Owner Portal" items={getOwnerSidebarItems(null)} />,
        { route: '/owner/venues' }
      )
    );

    const myVenuesLink = screen.getByRole('link', { name: /my venues/i });
    expect(myVenuesLink).toHaveAttribute('aria-current', 'page');

    const manageTables = screen.getByText('Manage Tables').closest('[aria-disabled="true"]');
    const venueBookings = screen.getByText('Venue Bookings').closest('[aria-disabled="true"]');
    expect(manageTables).toBeInTheDocument();
    expect(venueBookings).toBeInTheDocument();
  });

  it('supports price bounds 0.01 to 999999.99 on venue price input', async () => {
    const user = userEvent.setup();
    venueApi.createVenue.mockResolvedValue({ id: 5, name: 'Penny Club' });

    render(
      renderWithProviders(<OwnerCreateVenuePage />, {
        route: '/owner/venues/new',
        authValue: makeAuthValue({
          user: { id: 2, name: 'Owner', email: 'o@test.com', role: 'owner' },
          token: 'jwt',
          isAuthenticated: true,
        }),
      })
    );

    const priceInput = screen.getByLabelText(/price per hour/i);
    expect(priceInput).toHaveAttribute('min', '0.01');
    expect(priceInput).toHaveAttribute('max', '999999.99');

    await user.type(screen.getByLabelText(/venue name/i), 'Penny Club');
    await user.type(screen.getByLabelText(/address/i), '123 Road');
    await user.type(screen.getByLabelText(/city/i), 'Pune');
    await user.clear(priceInput);
    await user.type(priceInput, '0.50');
    await user.click(screen.getByRole('button', { name: /create venue/i }));

    await waitFor(() => {
      expect(venueApi.createVenue).toHaveBeenCalledWith(
        expect.objectContaining({ price_per_hour: '0.50' })
      );
    });
  });

  it('preserves pathname, search, and hash on post-login redirect', async () => {
    function LocationEcho() {
      const loc = useLocation();
      return <div data-testid="dest">{`${loc.pathname}${loc.search}${loc.hash}`}</div>;
    }

    render(
      <GoogleOAuthProvider clientId="test-client-id">
        <MemoryRouter
          initialEntries={[
            {
              pathname: '/login',
              state: {
                from: {
                  pathname: '/venues',
                  search: '?city=Bengaluru&page=2',
                  hash: '#featured',
                },
              },
            },
          ]}
        >
          <AuthContext.Provider
            value={makeAuthValue({
              user: { id: 1, name: 'Player', email: 'p@test.com', role: 'player' },
              token: 'jwt',
              isAuthenticated: true,
            })}
          >
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/venues" element={<LocationEcho />} />
            </Routes>
          </AuthContext.Provider>
        </MemoryRouter>
      </GoogleOAuthProvider>
    );

    expect(screen.getByTestId('dest')).toHaveTextContent('/venues?city=Bengaluru&page=2#featured');
  });

  it('catches render errors in ErrorBoundary and manages Modal focus', async () => {
    const user = userEvent.setup();
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    function Bomb() {
      throw new Error('Boom');
    }

    const { unmount } = render(
      <ErrorBoundary>
        <Bomb />
      </ErrorBoundary>
    );
    expect(screen.getByRole('heading', { name: /something went wrong/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /reload application/i })).toBeInTheDocument();
    consoleSpy.mockRestore();
    unmount();

    const onClose = vi.fn();
    render(
      <div>
        <button type="button">Opener</button>
        <Modal isOpen title="Focus Test" onClose={onClose}>
          <button type="button">First</button>
          <button type="button">Last</button>
        </Modal>
      </div>
    );

    const closeBtn = screen.getByRole('button', { name: /close modal/i });
    const firstBtn = screen.getByRole('button', { name: 'First' });
    const lastBtn = screen.getByRole('button', { name: 'Last' });
    expect(closeBtn).toHaveFocus();

    await user.tab();
    expect(firstBtn).toHaveFocus();
    await user.tab();
    expect(lastBtn).toHaveFocus();
    await user.tab();
    expect(closeBtn).toHaveFocus();

    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
