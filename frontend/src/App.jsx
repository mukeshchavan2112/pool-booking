import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { GoogleOAuthProvider } from '@react-oauth/google';
import { AuthProvider } from './context/AuthContext';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { NotFoundPage } from './pages/NotFoundPage';
import { AdminBookingsPage } from './pages/admin/AdminBookingsPage';
import { AdminOverviewPage } from './pages/admin/AdminOverviewPage';
import { AdminUsersPage } from './pages/admin/AdminUsersPage';
import { AdminVenuesPage } from './pages/admin/AdminVenuesPage';
import { ForgotPasswordPage } from './pages/auth/ForgotPasswordPage';
import { LoginPage } from './pages/auth/LoginPage';
import { ResetPasswordPage } from './pages/auth/ResetPasswordPage';
import { SignupPage } from './pages/auth/SignupPage';
import { VerifyEmailPage } from './pages/auth/VerifyEmailPage';
import { OwnerCreateVenuePage } from './pages/owner/OwnerCreateVenuePage';
import { OwnerEditVenuePage } from './pages/owner/OwnerEditVenuePage';
import { OwnerOverviewPage } from './pages/owner/OwnerOverviewPage';
import { OwnerTablesPage } from './pages/owner/OwnerTablesPage';
import { OwnerVenueBookingsPage } from './pages/owner/OwnerVenueBookingsPage';
import { OwnerVenuesPage } from './pages/owner/OwnerVenuesPage';
import { AccountSecurityPage } from './pages/player/AccountSecurityPage';
import { MyBookingsPage } from './pages/player/MyBookingsPage';
import { PlayerDashboardPage } from './pages/player/PlayerDashboardPage';
import { LandingPage } from './pages/public/LandingPage';
import { VenueDetailsPage } from './pages/public/VenueDetailsPage';
import { VenuesPage } from './pages/public/VenuesPage';
import { ProtectedRoute } from './routes/ProtectedRoute';
import { resolveGoogleClientId } from './utils/env';

export function AppRoutes() {
  return (
    <Routes>
      {/* Public Routes */}
      <Route path="/" element={<LandingPage />} />
      <Route path="/venues" element={<VenuesPage />} />
      <Route path="/venues/:venueId" element={<VenueDetailsPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/signup" element={<SignupPage />} />
      <Route path="/verify-email" element={<VerifyEmailPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />

      {/* Authenticated Player Routes */}
      <Route
        path="/dashboard"
        element={
          <ProtectedRoute>
            <PlayerDashboardPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/dashboard/bookings"
        element={
          <ProtectedRoute>
            <MyBookingsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/dashboard/security"
        element={
          <ProtectedRoute>
            <AccountSecurityPage />
          </ProtectedRoute>
        }
      />

      {/* Owner Routes (Owner & Admin) */}
      <Route
        path="/owner"
        element={
          <ProtectedRoute allowedRoles={['owner', 'admin']}>
            <OwnerOverviewPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/owner/venues"
        element={
          <ProtectedRoute allowedRoles={['owner', 'admin']}>
            <OwnerVenuesPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/owner/venues/new"
        element={
          <ProtectedRoute allowedRoles={['owner', 'admin']}>
            <OwnerCreateVenuePage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/owner/venues/:venueId"
        element={
          <ProtectedRoute allowedRoles={['owner', 'admin']}>
            <OwnerEditVenuePage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/owner/venues/:venueId/tables"
        element={
          <ProtectedRoute allowedRoles={['owner', 'admin']}>
            <OwnerTablesPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/owner/venues/:venueId/bookings"
        element={
          <ProtectedRoute allowedRoles={['owner', 'admin']}>
            <OwnerVenueBookingsPage />
          </ProtectedRoute>
        }
      />

      {/* Admin Routes */}
      <Route
        path="/admin"
        element={
          <ProtectedRoute allowedRoles={['admin']}>
            <AdminOverviewPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin/users"
        element={
          <ProtectedRoute allowedRoles={['admin']}>
            <AdminUsersPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin/bookings"
        element={
          <ProtectedRoute allowedRoles={['admin']}>
            <AdminBookingsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin/venues"
        element={
          <ProtectedRoute allowedRoles={['admin']}>
            <AdminVenuesPage />
          </ProtectedRoute>
        }
      />

      {/* 404 */}
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}

export default function App() {
  const googleClientId = resolveGoogleClientId(import.meta.env.VITE_GOOGLE_CLIENT_ID);

  const appTree = (
    <BrowserRouter>
      <ErrorBoundary>
        <AuthProvider>
          <AppRoutes />
          <Toaster
            position="top-right"
            toastOptions={{
              style: {
                background: '#10182b',
                color: '#f1f5f9',
                border: '1px solid #1f2d4d',
              },
            }}
          />
        </AuthProvider>
      </ErrorBoundary>
    </BrowserRouter>
  );

  if (!googleClientId) {
    return appTree;
  }

  return (
    <GoogleOAuthProvider clientId={googleClientId}>
      {appTree}
    </GoogleOAuthProvider>
  );
}
