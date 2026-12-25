import { createContext, useCallback, useEffect, useMemo, useState } from 'react';
import { authApi } from '../api/authApi';
import { setUnauthorizedHandler, TOKEN_STORAGE_KEY } from '../api/axios';
import { clearPendingBookingIntent } from '../utils/bookingIntent';

export const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_STORAGE_KEY));
  const [user, setUser] = useState(null);
  const [isLoading, setIsLoading] = useState(() =>
    Boolean(localStorage.getItem(TOKEN_STORAGE_KEY))
  );

  const clearSession = useCallback(() => {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    setToken(null);
    setUser(null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      clearSession();
    });
    return () => setUnauthorizedHandler(null);
  }, [clearSession]);

  const refreshUser = useCallback(async () => {
    const currentToken = localStorage.getItem(TOKEN_STORAGE_KEY);
    if (!currentToken) {
      clearSession();
      return null;
    }
    const profile = await authApi.getMe();
    setUser(profile);
    return profile;
  }, [clearSession]);

  useEffect(() => {
    let isMounted = true;

    async function restoreSession() {
      const storedToken = localStorage.getItem(TOKEN_STORAGE_KEY);
      if (!storedToken) {
        if (isMounted) setIsLoading(false);
        return;
      }

      try {
        const profile = await authApi.getMe();
        if (isMounted) {
          setToken(storedToken);
          setUser(profile);
        }
      } catch {
        if (isMounted) {
          clearSession();
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }

    restoreSession();
    return () => {
      isMounted = false;
    };
  }, [clearSession]);

  const establishSession = useCallback(async (authResponse) => {
    localStorage.setItem(TOKEN_STORAGE_KEY, authResponse.access_token);
    setToken(authResponse.access_token);
    setUser(authResponse.user);
    try {
      const fullProfile = await authApi.getMe();
      if (fullProfile && fullProfile.id) {
        setUser(fullProfile);
        return fullProfile;
      }
    } catch (error) {
      if (error?.response?.status === 401) {
        throw error;
      }
    }
    return authResponse.user;
  }, []);

  const login = useCallback(
    async (googleIdToken) => {
      const authResponse = await authApi.loginWithGoogle(googleIdToken);
      return establishSession(authResponse);
    },
    [establishSession]
  );

  const loginWithPassword = useCallback(
    async ({ email, password }) => {
      const authResponse = await authApi.loginWithPassword({ email, password });
      return establishSession(authResponse);
    },
    [establishSession]
  );

  const logout = useCallback(() => {
    clearPendingBookingIntent();
    clearSession();
  }, [clearSession]);

  const value = useMemo(
    () => ({
      user,
      token,
      isAuthenticated: Boolean(token && user),
      isLoading,
      login,
      loginWithPassword,
      logout,
      refreshUser,
    }),
    [user, token, isLoading, login, loginWithPassword, logout, refreshUser]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
