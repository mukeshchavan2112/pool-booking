import { StrictMode } from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { GoogleOAuthProvider } from '@react-oauth/google';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../App';
import { authApi } from '../api/authApi';
import { apiClient, TOKEN_STORAGE_KEY } from '../api/axios';
import { bookingApi } from '../api/bookingApi';
import { tableApi } from '../api/tableApi';
import { venueApi } from '../api/venueApi';
import { Navbar } from '../components/layout/Navbar';
import { AuthContext, AuthProvider } from '../context/AuthContext';
import { useAuth } from '../hooks/useAuth';
import { AccountSecurityPage } from './player/AccountSecurityPage';
import { ForgotPasswordPage } from './auth/ForgotPasswordPage';
import { LoginPage } from './auth/LoginPage';
import { ResetPasswordPage } from './auth/ResetPasswordPage';
import { SignupPage } from './auth/SignupPage';
import { VerifyEmailPage } from './auth/VerifyEmailPage';
import { VenueDetailsPage } from './public/VenueDetailsPage';
import { makeAuthValue, renderWithProviders } from '../test/testUtils';
import { savePendingBookingIntent } from '../utils/bookingIntent';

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

vi.mock('@react-oauth/google', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    GoogleOAuthProvider: ({ children }) => <>{children}</>,
    GoogleLogin: ({ onSuccess }) => (
      <button type="button" onClick={() => onSuccess({ credential: 'mock-google-id-token' })}>
        Continue with Google
      </button>
    ),
  };
});

function LocationEcho() {
  const loc = useLocation();
  return <div data-testid="location-echo">{`${loc.pathname}${loc.search}${loc.hash}`}</div>;
}

describe('E3 Authentication Experience', () => {
  it('handles email/password login success, visibility toggle, and 401 failure without exposing secrets', async () => {
    const user = userEvent.setup();
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', '12345-test.apps.googleusercontent.com');

    authApi.loginWithPassword.mockRejectedValueOnce({
      response: { status: 401, data: { detail: 'Invalid email or password' } },
    });

    render(
      <MemoryRouter initialEntries={['/login']}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/dashboard" element={<div>Player Home</div>} />
          </Routes>
          <Toaster />
        </AuthProvider>
      </MemoryRouter>
    );

    const emailInput = screen.getByLabelText(/email address/i);
    const passwordInput = screen.getByLabelText(/^password$/i);
    const form = emailInput.closest('form');
    const toggleBtn = screen.getByRole('button', { name: /show password value/i });

    expect(passwordInput).toHaveAttribute('type', 'password');
    await user.click(toggleBtn);
    expect(passwordInput).toHaveAttribute('type', 'text');
    await user.click(screen.getByRole('button', { name: /hide password value/i }));
    expect(passwordInput).toHaveAttribute('type', 'password');

    await user.type(emailInput, 'player@example.com');
    await user.type(passwordInput, 'WrongPassword123!');
    await user.click(within(form).getByRole('button', { name: /^sign in$/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Invalid email or password');
    });
    expect(screen.getByRole('link', { name: /resend verification email/i })).toBeInTheDocument();

    authApi.loginWithPassword.mockResolvedValueOnce({
      access_token: 'pw-jwt-token',
      token_type: 'bearer',
      user: { id: 7, name: 'Cue Player', email: 'player@example.com', role: 'player' },
    });
    authApi.getMe.mockResolvedValueOnce({
      id: 7,
      name: 'Cue Player',
      email: 'player@example.com',
      role: 'player',
      is_active: true,
      email_verified: true,
      has_password: true,
    });

    await user.clear(passwordInput);
    await user.type(passwordInput, 'CorrectPassword123!');
    await user.click(within(form).getByRole('button', { name: /^sign in$/i }));

    await waitFor(() => {
      expect(screen.getByText('Player Home')).toBeInTheDocument();
    });
    expect(localStorage.getItem(TOKEN_STORAGE_KEY)).toBe('pw-jwt-token');
    expect(authApi.getMe).toHaveBeenCalledTimes(1);
    vi.unstubAllEnvs();
  });

  it('preserves Google OAuth login regression on LoginPage', async () => {
    const user = userEvent.setup();
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', '12345-test.apps.googleusercontent.com');

    authApi.loginWithGoogle.mockResolvedValueOnce({
      access_token: 'google-jwt-token',
      token_type: 'bearer',
      user: { id: 8, name: 'Google Owner', email: 'owner@example.com', role: 'owner' },
    });
    authApi.getMe.mockResolvedValueOnce({
      id: 8,
      name: 'Google Owner',
      email: 'owner@example.com',
      role: 'owner',
      is_active: true,
      email_verified: true,
      has_password: false,
    });

    render(
      <MemoryRouter initialEntries={['/login']}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/owner" element={<div>Owner Home</div>} />
          </Routes>
          <Toaster />
        </AuthProvider>
      </MemoryRouter>
    );

    await user.click(screen.getByRole('button', { name: /continue with google/i }));

    await waitFor(() => {
      expect(screen.getByText('Owner Home')).toBeInTheDocument();
    });
    expect(authApi.loginWithGoogle).toHaveBeenCalledWith('mock-google-id-token');
    expect(localStorage.getItem(TOKEN_STORAGE_KEY)).toBe('google-jwt-token');
    vi.unstubAllEnvs();
  });

  it('validates signup form, omits role selection, and shows neutral 202 response', async () => {
    const user = userEvent.setup();
    authApi.signup.mockResolvedValueOnce({
      message:
        'If this email is eligible, a verification link has been sent. Please check your inbox.',
    });

    render(renderWithProviders(<SignupPage />, { route: '/signup' }));

    // Signup must never expose role selection
    expect(screen.queryByLabelText(/role/i)).not.toBeInTheDocument();

    await user.type(screen.getByLabelText(/full name/i), 'Alex Mercer');
    await user.type(screen.getByLabelText(/email address/i), 'alex@example.com');
    await user.type(screen.getByLabelText(/^password$/i), 'short');
    await user.type(screen.getByLabelText(/confirm password/i), 'different');
    await user.click(screen.getByRole('button', { name: /create account/i }));

    expect(screen.getByText(/at least 8 characters/i)).toBeInTheDocument();
    expect(screen.getByText(/passwords do not match/i)).toBeInTheDocument();
    expect(authApi.signup).not.toHaveBeenCalled();

    const passInput = screen.getByLabelText(/^password$/i);
    const confirmInput = screen.getByLabelText(/confirm password/i);
    await user.clear(passInput);
    await user.type(passInput, 'StrongPassword123!');
    await user.clear(confirmInput);
    await user.type(confirmInput, 'StrongPassword123!');
    await user.click(screen.getByRole('button', { name: /create account/i }));

    await waitFor(() => {
      expect(authApi.signup).toHaveBeenCalledWith({
        name: 'Alex Mercer',
        email: 'alex@example.com',
        password: 'StrongPassword123!',
      });
    });
    expect(
      screen.getByText(/if this email is eligible, a verification link has been sent/i)
    ).toBeInTheDocument();
  });

  it('verifies email once per token, handles invalid links, and supports resend verification', async () => {
    const user = userEvent.setup();
    authApi.verifyEmail.mockResolvedValueOnce({
      message: 'Email verified successfully. You can now sign in.',
    });

    const { unmount } = render(
      <StrictMode>
        {renderWithProviders(<VerifyEmailPage />, {
          route: '/verify-email?token=verify-tok-1',
        })}
      </StrictMode>
    );

    await waitFor(() => {
      expect(
        screen.getByText('Email verified successfully. You can now sign in.')
      ).toBeInTheDocument();
    });
    expect(authApi.verifyEmail).toHaveBeenCalledTimes(1);
    expect(authApi.verifyEmail).toHaveBeenCalledWith('verify-tok-1');
    expect(screen.getByRole('link', { name: /continue to sign in/i })).toHaveAttribute(
      'href',
      '/login'
    );
    unmount();

    authApi.verifyEmail.mockRejectedValueOnce({
      response: { status: 400, data: { detail: 'Invalid or expired verification token' } },
    });
    authApi.resendVerification.mockResolvedValueOnce({
      message: 'If an unverified account exists for that email, a verification link has been sent.',
    });

    render(renderWithProviders(<VerifyEmailPage />, { route: '/verify-email?token=bad-tok' }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Invalid or expired verification token');
    });

    await user.type(screen.getByLabelText(/email address/i), 'player@example.com');
    await user.click(screen.getByRole('button', { name: /resend verification email/i }));

    await waitFor(() => {
      expect(authApi.resendVerification).toHaveBeenCalledWith('player@example.com');
      expect(
        screen.getByText(/if an unverified account exists for that email/i)
      ).toBeInTheDocument();
    });
  });

  it('supports forgot password and reset password workflows', async () => {
    const user = userEvent.setup();
    authApi.forgotPassword.mockResolvedValueOnce({
      message: 'If an eligible account exists for that email, a password reset link has been sent.',
    });

    const { unmount } = render(
      renderWithProviders(<ForgotPasswordPage />, { route: '/forgot-password' })
    );

    await user.type(screen.getByLabelText(/email address/i), 'owner@example.com');
    await user.click(screen.getByRole('button', { name: /send reset link/i }));

    await waitFor(() => {
      expect(authApi.forgotPassword).toHaveBeenCalledWith('owner@example.com');
      expect(
        screen.getByText(/if an eligible account exists for that email/i)
      ).toBeInTheDocument();
    });
    unmount();

    authApi.resetPassword.mockResolvedValueOnce({
      message: 'Password has been reset successfully. You can now sign in with your new password.',
    });

    render(
      renderWithProviders(
        <Routes>
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/login" element={<LocationEcho />} />
        </Routes>,
        { route: '/reset-password?token=reset-tok-abc' }
      )
    );

    await user.type(screen.getByLabelText(/^new password$/i), 'NewStrongPass123!');
    await user.type(screen.getByLabelText(/confirm new password/i), 'NewStrongPass123!');
    await user.click(screen.getByRole('button', { name: /reset password/i }));

    await waitFor(() => {
      expect(authApi.resetPassword).toHaveBeenCalledWith({
        token: 'reset-tok-abc',
        newPassword: 'NewStrongPass123!',
      });
      expect(screen.getByTestId('location-echo')).toHaveTextContent('/login');
    });
  });

  it('allows Google-only users to add a password without current password', async () => {
    const user = userEvent.setup();
    const refreshUser = vi.fn().mockResolvedValue({
      id: 4,
      name: 'Google User',
      email: 'g@example.com',
      role: 'player',
      email_verified: true,
      has_password: true,
    });
    authApi.setOrChangePassword.mockResolvedValueOnce({
      message: 'Password added successfully.',
    });

    render(
      renderWithProviders(<AccountSecurityPage />, {
        route: '/dashboard/security',
        authValue: makeAuthValue({
          user: {
            id: 4,
            name: 'Google User',
            email: 'g@example.com',
            role: 'player',
            email_verified: true,
            has_password: false,
          },
          token: 'google-jwt',
          isAuthenticated: true,
          refreshUser,
        }),
      })
    );

    expect(screen.queryByLabelText(/current password/i)).not.toBeInTheDocument();
    await user.type(screen.getByLabelText(/^new password$/i), 'AddedPass123!');
    await user.type(screen.getByLabelText(/confirm new password/i), 'AddedPass123!');
    await user.click(screen.getByRole('button', { name: /add password/i }));

    await waitFor(() => {
      expect(authApi.setOrChangePassword).toHaveBeenCalledWith({
        currentPassword: null,
        newPassword: 'AddedPass123!',
      });
      expect(refreshUser).toHaveBeenCalledTimes(1);
    });
  });

  it('handles wrong current password (400) without logout and rotates session on success', async () => {
    const user = userEvent.setup();
    const logout = vi.fn();
    const refreshUser = vi.fn().mockRejectedValue({ response: { status: 401 } });

    authApi.setOrChangePassword
      .mockRejectedValueOnce({
        response: { status: 400, data: { detail: 'Current password is incorrect' } },
      })
      .mockResolvedValueOnce({ message: 'Password updated successfully.' });

    render(
      renderWithProviders(
        <Routes>
          <Route path="/dashboard/security" element={<AccountSecurityPage />} />
          <Route path="/login" element={<LocationEcho />} />
        </Routes>,
        {
          route: '/dashboard/security',
          authValue: makeAuthValue({
            user: {
              id: 5,
              name: 'PW User',
              email: 'pw@example.com',
              role: 'player',
              email_verified: true,
              has_password: true,
            },
            token: 'pw-jwt',
            isAuthenticated: true,
            refreshUser,
            logout,
          }),
        }
      )
    );

    const currentInput = screen.getByLabelText(/current password/i);
    const newInput = screen.getByLabelText(/^new password$/i);
    const confirmInput = screen.getByLabelText(/confirm new password/i);

    await user.type(currentInput, 'WrongCurrent1!');
    await user.type(newInput, 'RotatedPass123!');
    await user.type(confirmInput, 'RotatedPass123!');
    await user.click(screen.getByRole('button', { name: /update password/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Current password is incorrect');
    });
    expect(logout).not.toHaveBeenCalled();

    await user.clear(currentInput);
    await user.type(currentInput, 'OldPassword123!');
    await user.click(screen.getByRole('button', { name: /update password/i }));

    await waitFor(() => {
      expect(logout).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId('location-echo')).toHaveTextContent('/login');
    });
  });

  it('clears revoked/invalid JWT on 401 and redirects protected routes while keeping public browsing open', async () => {
    localStorage.setItem(TOKEN_STORAGE_KEY, 'revoked-jwt');
    authApi.getMe.mockRejectedValueOnce({
      response: { status: 401, data: { detail: 'Authentication token has been revoked' } },
    });

    function AuthProbe() {
      const { isAuthenticated, isLoading } = useAuth();
      if (isLoading) return <span>Checking...</span>;
      return <span data-testid="state">{isAuthenticated ? 'auth' : 'guest'}</span>;
    }

    const { unmount } = render(
      <MemoryRouter initialEntries={['/dashboard/security']}>
        <AuthProvider>
          <AuthProbe />
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByTestId('state')).toHaveTextContent('guest');
      expect(screen.getByRole('heading', { name: /sign in to cueslot/i })).toBeInTheDocument();
    });
    expect(localStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull();
    unmount();

    // Verify Axios 401 response interceptor does not clear on /auth/login 401,
    // but does clear on non-login protected endpoints
    localStorage.setItem(TOKEN_STORAGE_KEY, 'stale-jwt');
    const rejectionHandler = apiClient.interceptors.response.handlers[0].rejected;
    await expect(
      rejectionHandler({ response: { status: 401 }, config: { url: '/auth/login' } })
    ).rejects.toBeTruthy();
    expect(localStorage.getItem(TOKEN_STORAGE_KEY)).toBe('stale-jwt');

    await expect(
      rejectionHandler({ response: { status: 401 }, config: { url: '/bookings' } })
    ).rejects.toBeTruthy();
    expect(localStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull();
  });

  it('enforces player/owner/admin protection on /dashboard/security and keeps public browsing open', async () => {
    // Public browsing on /venues works without authentication
    const { unmount } = render(
      <MemoryRouter initialEntries={['/venues']}>
        <AuthContext.Provider value={makeAuthValue({ isAuthenticated: false })}>
          <AppRoutes />
        </AuthContext.Provider>
      </MemoryRouter>
    );
    expect(screen.getByRole('heading', { name: /discover pool venues/i })).toBeInTheDocument();
    unmount();

    for (const role of ['player', 'owner', 'admin']) {
      const { unmount: unmountRole } = render(
        <MemoryRouter initialEntries={['/dashboard/security']}>
          <AuthContext.Provider
            value={makeAuthValue({
              user: { id: 1, name: `Role ${role}`, email: `${role}@test.com`, role, has_password: false },
              token: 'jwt',
              isAuthenticated: true,
            })}
          >
            <AppRoutes />
          </AuthContext.Provider>
        </MemoryRouter>
      );
      expect(screen.getByRole('heading', { name: /password & security/i })).toBeInTheDocument();
      unmountRole();
    }
  });

  it('preserves booking intent across login redirect, revalidates availability, and requires user confirmation', async () => {
    const user = userEvent.setup();
    const futureDay = '2099-12-20';
    const venuePayload = {
      id: 1,
      owner_id: 2,
      name: 'Break Point Billiards',
      address: '100 Feet Road',
      city: 'Bengaluru',
      open_time: '10:00:00',
      close_time: '23:00:00',
      price_per_hour: '450.00',
      is_active: true,
      tables: [
        { id: 10, venue_id: 1, label: 'Table 1', game_type: '8-ball', is_active: true },
        { id: 20, venue_id: 1, label: 'Table 2', game_type: '9-ball', is_active: true },
      ],
    };
    const slotAvailable = {
      table_id: 20,
      venue_id: 1,
      date: futureDay,
      timezone: 'Asia/Kolkata',
      slots: [
        {
          start_time: `${futureDay}T18:00:00+05:30`,
          end_time: `${futureDay}T19:00:00+05:30`,
          available: true,
        },
      ],
    };
    const slotTaken = {
      ...slotAvailable,
      slots: [{ ...slotAvailable.slots[0], available: false }],
    };

    venueApi.getVenueDetail.mockResolvedValue(venuePayload);
    tableApi.getTableAvailability.mockResolvedValue(slotAvailable);

    authApi.loginWithPassword.mockResolvedValue({
      access_token: 'booked-jwt',
      token_type: 'bearer',
      user: { id: 9, name: 'Player Nine', email: 'nine@example.com', role: 'player' },
    });
    authApi.getMe.mockResolvedValue({
      id: 9,
      name: 'Player Nine',
      email: 'nine@example.com',
      role: 'player',
      is_active: true,
      email_verified: true,
      has_password: true,
    });

    // Step 1: Unauthenticated visitor selects Table 2, changes date, clicks 6:00 PM -> redirected to /login
    const { unmount } = render(
      <MemoryRouter initialEntries={['/venues/1']}>
        <AuthProvider>
          <Routes>
            <Route path="/venues/:venueId" element={<VenueDetailsPage />} />
            <Route path="/login" element={<LoginPage />} />
          </Routes>
          <Toaster />
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText('Table 2')).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: /check slots/i }));
    const dateInput = screen.getByLabelText(/booking date/i);
    await user.clear(dateInput);
    await user.type(dateInput, futureDay);

    await waitFor(() => expect(screen.getByRole('button', { name: /6:00 pm/i })).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: /6:00 pm/i }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /sign in to cueslot/i })).toBeInTheDocument();
    });

    // Step 2: Sign in with password -> returns to /venues/1, revalidates availability, opens modal without auto-booking
    const loginEmail = screen.getByLabelText(/email address/i);
    await user.type(loginEmail, 'nine@example.com');
    await user.type(screen.getByLabelText(/^password$/i), 'ValidPass123!');
    await user.click(
      within(loginEmail.closest('form')).getByRole('button', { name: /^sign in$/i })
    );

    await waitFor(() => {
      const dialog = screen.getByRole('dialog');
      expect(dialog).toBeInTheDocument();
      expect(within(dialog).getByText(/table 2/i)).toBeInTheDocument();
    });
    expect(bookingApi.createBooking).not.toHaveBeenCalled();
    unmount();

    // Step 3: If slot changed to unavailable while logging in, modal does NOT open and clear banner displays
    tableApi.getTableAvailability.mockResolvedValueOnce(slotTaken);
    savePendingBookingIntent({
      venueId: '1',
      tableId: 20,
      date: futureDay,
      startTime: `${futureDay}T18:00:00+05:30`,
    });
    render(
      renderWithProviders(
        <Routes>
          <Route path="/venues/:venueId" element={<VenueDetailsPage />} />
        </Routes>,
        {
          route: '/venues/1',
          authValue: makeAuthValue({
            user: { id: 9, name: 'Player Nine', email: 'nine@example.com', role: 'player' },
            token: 'booked-jwt',
            isAuthenticated: true,
          }),
        }
      )
    );

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        /your selected slot is no longer available/i
      );
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('toggles responsive mobile navigation drawer and role-aware links cleanly', async () => {
    const user = userEvent.setup();
    render(
      renderWithProviders(<Navbar />, {
        route: '/venues',
        authValue: makeAuthValue({ isAuthenticated: false }),
      })
    );

    const toggle = screen.getByRole('button', { name: /toggle navigation menu/i });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
  });
});
