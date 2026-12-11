import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { authApi } from '../api/authApi';
import { TOKEN_STORAGE_KEY } from '../api/axios';
import { AuthProvider } from '../context/AuthContext';
import { useAuth } from '../hooks/useAuth';

vi.mock('../api/authApi', () => ({
  authApi: {
    loginWithGoogle: vi.fn(),
    getMe: vi.fn(),
    becomeOwner: vi.fn(),
  },
}));

function AuthProbe() {
  const { user, isAuthenticated, isLoading, login, logout } = useAuth();
  if (isLoading) return <p>Loading session...</p>;
  return (
    <div>
      <p data-testid="auth-status">{isAuthenticated ? 'authenticated' : 'guest'}</p>
      <p data-testid="user-email">{user?.email || 'none'}</p>
      <button type="button" onClick={() => login('google-id-token')}>
        Login
      </button>
      <button type="button" onClick={logout}>
        Logout
      </button>
    </div>
  );
}

describe('AuthContext', () => {
  it('logs in via Google token, persists JWT, and logs out', async () => {
    const user = userEvent.setup();
    authApi.loginWithGoogle.mockResolvedValue({
      access_token: 'backend-jwt-123',
      token_type: 'bearer',
      user: { id: 1, name: 'Player One', email: 'player@example.com', role: 'player' },
    });

    render(
      <AuthProvider>
        <AuthProbe />
      </AuthProvider>
    );

    expect(screen.getByTestId('auth-status')).toHaveTextContent('guest');
    await user.click(screen.getByRole('button', { name: 'Login' }));

    await waitFor(() => {
      expect(screen.getByTestId('auth-status')).toHaveTextContent('authenticated');
    });
    expect(screen.getByTestId('user-email')).toHaveTextContent('player@example.com');
    expect(localStorage.getItem(TOKEN_STORAGE_KEY)).toBe('backend-jwt-123');

    await user.click(screen.getByRole('button', { name: 'Logout' }));
    expect(screen.getByTestId('auth-status')).toHaveTextContent('guest');
    expect(localStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull();
  });

  it('restores session via GET /me and clears invalid stored token', async () => {
    localStorage.setItem(TOKEN_STORAGE_KEY, 'stored-jwt');
    authApi.getMe.mockResolvedValueOnce({
      id: 2,
      name: 'Owner User',
      email: 'owner@example.com',
      role: 'owner',
      is_active: true,
    });

    const { unmount } = render(
      <AuthProvider>
        <AuthProbe />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('auth-status')).toHaveTextContent('authenticated');
    });
    expect(screen.getByTestId('user-email')).toHaveTextContent('owner@example.com');
    unmount();

    // Invalid token clears session
    localStorage.setItem(TOKEN_STORAGE_KEY, 'expired-jwt');
    authApi.getMe.mockRejectedValueOnce({ response: { status: 401 } });

    render(
      <AuthProvider>
        <AuthProbe />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('auth-status')).toHaveTextContent('guest');
    });
    expect(localStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull();
  });
});
