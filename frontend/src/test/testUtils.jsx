import { MemoryRouter } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { AuthContext } from '../context/AuthContext';

export function makeAuthValue(overrides = {}) {
  return {
    user: null,
    token: null,
    isAuthenticated: false,
    isLoading: false,
    login: async () => null,
    loginWithPassword: async () => null,
    logout: () => {},
    refreshUser: async () => null,
    ...overrides,
  };
}

export function renderWithProviders(
  ui,
  { route = '/', authValue = makeAuthValue() } = {}
) {
  return (
    <MemoryRouter initialEntries={[route]}>
      <AuthContext.Provider value={authValue}>
        {ui}
        <Toaster />
      </AuthContext.Provider>
    </MemoryRouter>
  );
}
