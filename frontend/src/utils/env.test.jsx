import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import { LoginPage } from '../pages/auth/LoginPage';
import { makeAuthValue } from '../test/testUtils';
import { resolveApiBaseUrl, resolveGoogleClientId } from './env';

describe('Deployment environment validation & Google OAuth fallback', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('validates and normalizes VITE_API_URL in production vs development', () => {
    expect(
      resolveApiBaseUrl('https://pool-api.onrender.com/api/', { isProd: true })
    ).toBe('https://pool-api.onrender.com/api');
    expect(
      resolveApiBaseUrl('https://pool-api.onrender.com', { isProd: true })
    ).toBe('https://pool-api.onrender.com/api');
    expect(
      resolveApiBaseUrl('https://pool-api.onrender.com/api/api/', { isProd: true })
    ).toBe('https://pool-api.onrender.com/api');

    expect(() => resolveApiBaseUrl('', { isProd: true })).toThrow(/required/i);
    expect(() => resolveApiBaseUrl(undefined, { isProd: true })).toThrow(/required/i);
    expect(() => resolveApiBaseUrl('not-a-url', { isProd: true })).toThrow(/valid http/i);
    expect(() => resolveApiBaseUrl('ftp://pool-api.onrender.com', { isProd: true })).toThrow(
      /http or https/i
    );
    expect(() =>
      resolveApiBaseUrl('http://pool-api.onrender.com/api', { isProd: true })
    ).toThrow(/https/i);
    expect(() =>
      resolveApiBaseUrl('https://localhost:8000/api', { isProd: true })
    ).toThrow(/localhost/i);
    expect(() =>
      resolveApiBaseUrl('https://127.0.0.1:8000/api', { isProd: true })
    ).toThrow(/localhost/i);
    expect(() =>
      resolveApiBaseUrl('https://127.0.0.2:8000/api', { isProd: true })
    ).toThrow(/localhost/i);
    expect(() =>
      resolveApiBaseUrl('https://[::1]:8000/api', { isProd: true })
    ).toThrow(/localhost/i);
    expect(() =>
      resolveApiBaseUrl('https://[0:0:0:0:0:0:0:1]:8000/api', { isProd: true })
    ).toThrow(/localhost/i);
    expect(() =>
      resolveApiBaseUrl('https://[::ffff:127.0.0.2]:8000/api', { isProd: true })
    ).toThrow(/localhost/i);

    expect(resolveApiBaseUrl('', { isProd: false })).toBe('http://localhost:8000/api');
    expect(resolveApiBaseUrl('http://localhost:8000/api/', { isProd: false })).toBe(
      'http://localhost:8000/api'
    );
  });

  it('rejects empty and placeholder Google Client IDs cleanly', () => {
    expect(resolveGoogleClientId('')).toBeNull();
    expect(resolveGoogleClientId('your_google_client_id')).toBeNull();
    expect(resolveGoogleClientId('unconfigured-client-id')).toBeNull();
    expect(
      resolveGoogleClientId('your-google-oauth-client-id.apps.googleusercontent.com')
    ).toBeNull();
    expect(resolveGoogleClientId('1234567890-abc.apps.googleusercontent.com')).toBe(
      '1234567890-abc.apps.googleusercontent.com'
    );
  });

  it('renders clear configuration notice on LoginPage without GoogleOAuthProvider when unconfigured', () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'your-google-oauth-client-id.apps.googleusercontent.com');

    render(
      <MemoryRouter>
        <AuthContext.Provider value={makeAuthValue({ isAuthenticated: false })}>
          <LoginPage />
        </AuthContext.Provider>
      </MemoryRouter>
    );

    expect(screen.getByText(/google oauth client id not configured/i)).toBeInTheDocument();
  });
});
