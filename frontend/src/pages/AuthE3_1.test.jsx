import { StrictMode } from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { GoogleOAuthProvider } from '@react-oauth/google';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../App';
import { authApi } from '../api/authApi';
import { TOKEN_STORAGE_KEY } from '../api/axios';
import { tableApi } from '../api/tableApi';
import { venueApi } from '../api/venueApi';
import { AuthContext, AuthProvider } from '../context/AuthContext';
import { useAuth } from '../hooks/useAuth';
import {
  clearPendingBookingIntent,
  getPendingBookingIntent,
  PENDING_BOOKING_INTENT_KEY,
  savePendingBookingIntent,
} from '../utils/bookingIntent';
import {
  isSafeInternalPath,
  resolveSafeRedirectPath,
  sanitizeRedirectLocation,
} from '../utils/redirectUtils';
import { LoginPage } from './auth/LoginPage';
import { ResetPasswordPage } from './auth/ResetPasswordPage';
import { VerifyEmailPage } from './auth/VerifyEmailPage';
import { VenueDetailsPage } from './public/VenueDetailsPage';
import { makeAuthValue, renderWithProviders } from '../test/testUtils';

vi.mock('../api/authApi', () => ({
  authApi: {
    loginWithGoogle: vi.fn(),
    loginWithPassword: vi.fn(),
    signup: vi.fn(),
    verifyEmail: vi.fn(),
    resendVerification: vi.fn(),
    forgotPassword: vi.fn(),
    resetPassword: vi.fn(),
    setOrChangePassword: vi.fn(),
    getMe: vi.fn(),
    becomeOwner: vi.fn(),
  },
}));

vi.mock('../api/venueApi', () => ({
  venueApi: {
    listVenues: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, page_size: 10 }),
    getVenueDetail: vi.fn(),
    listMyVenues: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, page_size: 50 }),
  },
}));

vi.mock('../api/tableApi', () => ({
  tableApi: {
    getTableAvailability: vi.fn(),
  },
}));

vi.mock('../api/bookingApi', () => ({
  bookingApi: {
    createBooking: vi.fn(),
    getMyBookings: vi.fn().mockResolvedValue([]),
  },
}));

vi.mock('../api/adminApi', () => ({
  adminApi: {
    listUsers: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, page_size: 1 }),
    listBookings: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, page_size: 1 }),
  },
}));

function UrlProbe() {
  const loc = useLocation();
  return <div data-testid="current-url">{`${loc.pathname}${loc.search}${loc.hash}`}</div>;
}

describe('E3.1 Security Fixes & Regression Coverage', () => {
  it('validates internal redirect paths and blocks protocol-relative, external, and backslash bypasses', () => {
    expect(isSafeInternalPath('/dashboard')).toBe(true);
    expect(isSafeInternalPath('/venues/12?date=2099-12-20#slots')).toBe(true);

    for (const unsafe of [
      '',
      '//evil.example.com',
      '///evil.example.com',
      '/\\evil.example.com',
      '\\/evil.example.com',
      'https://evil.example.com/phish',
      'http://evil.example.com',
      'javascript:alert(1)',
      'data:text/html,<script>',
      '/venues\r\nLocation: https://evil.example.com',
      'venues/1',
    ]) {
      expect(isSafeInternalPath(unsafe)).toBe(false);
    }

    expect(
      sanitizeRedirectLocation({
        pathname: '/venues/5',
        search: '?city=Pune',
        hash: '#slots',
      })
    ).toEqual({
      pathname: '/venues/5',
      search: '?city=Pune',
      hash: '#slots',
    });
    expect(sanitizeRedirectLocation({ pathname: '//evil.example.com' })).toBeNull();
    expect(sanitizeRedirectLocation({ pathname: '/\\evil.example.com' })).toBeNull();
    expect(sanitizeRedirectLocation({ pathname: '/login' })).toBeNull();

    expect(resolveSafeRedirectPath({ pathname: 'https://evil.example.com' }, '/dashboard')).toBe(
      '/dashboard'
    );
    expect(resolveSafeRedirectPath({ pathname: '//evil.example.com' }, '/dashboard')).toBe(
      '/dashboard'
    );
  });

  it('rejects unsafe redirect state on LoginPage and falls back to safe dashboard route', () => {
    render(
      <MemoryRouter
        initialEntries={[
          {
            pathname: '/login',
            state: { from: { pathname: '//evil.example.com', search: '?steal=1' } },
          },
        ]}
      >
        <AuthContext.Provider
          value={makeAuthValue({
            user: { id: 1, name: 'Safe Player', email: 'safe@example.com', role: 'player' },
            token: 'jwt',
            isAuthenticated: true,
          })}
        >
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/dashboard" element={<UrlProbe />} />
          </Routes>
        </AuthContext.Provider>
      </MemoryRouter>
    );

    expect(screen.getByTestId('current-url')).toHaveTextContent('/dashboard');
  });

  it('removes consumed verification token from browser URL on success and handles missing verify/reset tokens', async () => {
    authApi.verifyEmail.mockResolvedValueOnce({
      message: 'Email verified successfully. You can now sign in.',
    });

    const { unmount } = render(
      <StrictMode>
        <MemoryRouter initialEntries={['/verify-email?token=sensitive-raw-token-123']}>
          <AuthContext.Provider value={makeAuthValue()}>
            <VerifyEmailPage />
            <UrlProbe />
            <Toaster />
          </AuthContext.Provider>
        </MemoryRouter>
      </StrictMode>
    );

    await waitFor(() => {
      expect(
        screen.getByText('Email verified successfully. You can now sign in.')
      ).toBeInTheDocument();
      expect(screen.getByTestId('current-url')).toHaveTextContent('/verify-email');
    });
    expect(screen.getByTestId('current-url').textContent).not.toContain('sensitive-raw-token-123');
    expect(authApi.verifyEmail).toHaveBeenCalledTimes(1);
    unmount();

    // Missing verification token state
    const { unmount: unmountNoVerify } = render(
      renderWithProviders(<VerifyEmailPage />, { route: '/verify-email' })
    );
    expect(
      screen.getByText(/enter your email address below to receive a fresh verification link/i)
    ).toBeInTheDocument();
    expect(authApi.verifyEmail).toHaveBeenCalledTimes(1);
    unmountNoVerify();

    // Missing reset token state
    render(renderWithProviders(<ResetPasswordPage />, { route: '/reset-password' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/missing password reset token/i);
  });

  it('enforces booking intent TTL, clears malformed/mismatched/logout intents, and handles deleted table', async () => {
    const user = userEvent.setup();

    // Expired intent is rejected and cleared
    savePendingBookingIntent(
      {
        venueId: '1',
        tableId: 10,
        date: '2099-12-20',
        startTime: '2099-12-20T18:00:00+05:30',
      },
      -1000
    );
    expect(getPendingBookingIntent('1')).toBeNull();
    expect(sessionStorage.getItem(PENDING_BOOKING_INTENT_KEY)).toBeNull();

    // Malformed JSON is cleared
    sessionStorage.setItem(PENDING_BOOKING_INTENT_KEY, '{bad-json');
    expect(getPendingBookingIntent('1')).toBeNull();
    expect(sessionStorage.getItem(PENDING_BOOKING_INTENT_KEY)).toBeNull();

    // Mismatched venue clears abandoned intent
    savePendingBookingIntent({
      venueId: '1',
      tableId: 10,
      date: '2099-12-20',
      startTime: '2099-12-20T18:00:00+05:30',
    });
    expect(getPendingBookingIntent('2')).toBeNull();
    expect(sessionStorage.getItem(PENDING_BOOKING_INTENT_KEY)).toBeNull();

    // Logout clears any pending booking intent
    savePendingBookingIntent({
      venueId: '1',
      tableId: 10,
      date: '2099-12-20',
      startTime: '2099-12-20T18:00:00+05:30',
    });

    function LogoutProbe() {
      const { logout } = useAuth();
      return (
        <button type="button" onClick={logout}>
          Sign Out
        </button>
      );
    }

    const { unmount } = render(
      <AuthProvider>
        <LogoutProbe />
      </AuthProvider>
    );
    await user.click(screen.getByRole('button', { name: /sign out/i }));
    expect(sessionStorage.getItem(PENDING_BOOKING_INTENT_KEY)).toBeNull();
    unmount();

    // Deleted table in booking intent shows alert banner and clears storage
    savePendingBookingIntent({
      venueId: '1',
      tableId: 999,
      date: '2099-12-20',
      startTime: '2099-12-20T18:00:00+05:30',
    });
    venueApi.getVenueDetail.mockResolvedValueOnce({
      id: 1,
      owner_id: 2,
      name: 'Break Point',
      address: 'Road 1',
      city: 'Bengaluru',
      open_time: '10:00:00',
      close_time: '23:00:00',
      price_per_hour: '500.00',
      is_active: true,
      tables: [{ id: 10, venue_id: 1, label: 'Table 1', game_type: '8-ball', is_active: true }],
    });
    tableApi.getTableAvailability.mockResolvedValueOnce({
      table_id: 10,
      venue_id: 1,
      date: '2099-12-20',
      timezone: 'Asia/Kolkata',
      slots: [],
    });

    render(
      renderWithProviders(
        <Routes>
          <Route path="/venues/:venueId" element={<VenueDetailsPage />} />
        </Routes>,
        {
          route: '/venues/1',
          authValue: makeAuthValue({
            user: { id: 1, name: 'Player', email: 'p@test.com', role: 'player' },
            token: 'jwt',
            isAuthenticated: true,
          }),
        }
      )
    );

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        /the previously selected table is no longer available/i
      );
    });
    expect(sessionStorage.getItem(PENDING_BOOKING_INTENT_KEY)).toBeNull();
    clearPendingBookingIntent();
  });

  it('waits cleanly during AuthContext session restoration so venue detail is fetched only once', async () => {
    localStorage.setItem(TOKEN_STORAGE_KEY, 'restoring-jwt');
    let resolveMe;
    authApi.getMe.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveMe = resolve;
        })
    );

    venueApi.getVenueDetail.mockResolvedValue({
      id: 1,
      owner_id: 2,
      name: 'Restored Club',
      address: 'Road 2',
      city: 'Pune',
      open_time: '10:00:00',
      close_time: '22:00:00',
      price_per_hour: '400.00',
      is_active: true,
      tables: [{ id: 11, venue_id: 1, label: 'Table 1', game_type: '8-ball', is_active: true }],
    });
    tableApi.getTableAvailability.mockResolvedValue({
      table_id: 11,
      venue_id: 1,
      date: '2099-12-20',
      timezone: 'Asia/Kolkata',
      slots: [],
    });

    render(
      <MemoryRouter initialEntries={['/venues/1']}>
        <AuthProvider>
          <Routes>
            <Route path="/venues/:venueId" element={<VenueDetailsPage />} />
          </Routes>
          <Toaster />
        </AuthProvider>
      </MemoryRouter>
    );

    // Must not fire venue fetch before session restoration finishes
    expect(venueApi.getVenueDetail).not.toHaveBeenCalled();

    await act(async () => {
      resolveMe({
        id: 5,
        name: 'Restored Player',
        email: 'restored@example.com',
        role: 'player',
        is_active: true,
        email_verified: true,
        has_password: true,
      });
    });

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Restored Club' })).toBeInTheDocument();
    });
    expect(venueApi.getVenueDetail).toHaveBeenCalledTimes(1);
    expect(tableApi.getTableAvailability).toHaveBeenCalledTimes(1);
  });

  it('redirects cleanly to /login with password-change notice after rotation without ProtectedRoute race', async () => {
    const user = userEvent.setup();
    localStorage.setItem(TOKEN_STORAGE_KEY, 'active-pw-jwt');
    authApi.getMe.mockResolvedValueOnce({
      id: 21,
      name: 'Rotating Player',
      email: 'rotate@example.com',
      role: 'player',
      is_active: true,
      email_verified: true,
      has_password: true,
    });
    authApi.setOrChangePassword.mockResolvedValueOnce({
      message: 'Password updated successfully.',
    });

    render(
      <GoogleOAuthProvider clientId="test-client-id">
        <MemoryRouter initialEntries={['/dashboard/security']}>
          <AuthProvider>
            <AppRoutes />
            <Toaster />
          </AuthProvider>
        </MemoryRouter>
      </GoogleOAuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /password & security/i })).toBeInTheDocument();
    });

    await user.type(screen.getByLabelText(/current password/i), 'OldStrongPass1!');
    await user.type(screen.getByLabelText(/^new password$/i), 'NewStrongPass2!');
    await user.type(screen.getByLabelText(/confirm new password/i), 'NewStrongPass2!');
    await user.click(screen.getByRole('button', { name: /update password/i }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /sign in to cueslot/i })).toBeInTheDocument();
      expect(
        screen.getByText(/your password has been updated and active sessions were signed out/i)
      ).toBeInTheDocument();
    });
    expect(localStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull();
  });
});
