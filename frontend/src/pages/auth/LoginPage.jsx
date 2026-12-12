import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { GoogleLogin } from '@react-oauth/google';
import { AlertCircle, CircleDot, ShieldCheck } from 'lucide-react';
import toast from 'react-hot-toast';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { useAuth } from '../../hooks/useAuth';
import { PublicLayout } from '../../layouts/PublicLayout';
import { resolveGoogleClientId } from '../../utils/env';
import { extractErrorMessage } from '../../utils/errorUtils';

export function LoginPage() {
  const googleClientId = resolveGoogleClientId(import.meta.env.VITE_GOOGLE_CLIENT_ID);
  const hasGoogleClientId = Boolean(googleClientId);
  const { isAuthenticated, isLoading, user, login } = useAuth();
  const [submitting, setSubmitting] = useState(false);
  const [authError, setAuthError] = useState(null);
  const navigate = useNavigate();
  const location = useLocation();

  if (isLoading) {
    return <LoadingSpinner fullScreen label="Checking authentication..." />;
  }

  const fromLocation = location.state?.from;
  const redirectFrom = fromLocation?.pathname
    ? `${fromLocation.pathname}${fromLocation.search || ''}${fromLocation.hash || ''}`
    : null;

  if (isAuthenticated && user) {
    const defaultTarget =
      user.role === 'admin'
        ? '/admin'
        : user.role === 'owner'
        ? '/owner'
        : '/dashboard';
    const target = redirectFrom || defaultTarget;
    return <Navigate to={target} replace />;
  }

  const handleGoogleSuccess = async (credentialResponse) => {
    const idToken = credentialResponse?.credential;
    if (!idToken) {
      setAuthError('Google login did not return an ID token.');
      return;
    }

    setSubmitting(true);
    setAuthError(null);
    try {
      const loggedInUser = await login(idToken);
      toast.success(`Welcome back, ${loggedInUser.name}!`);
      const fallbackPath =
        loggedInUser.role === 'admin'
          ? '/admin'
          : loggedInUser.role === 'owner'
          ? '/owner'
          : '/dashboard';
      const destination = redirectFrom || fallbackPath;
      navigate(destination, { replace: true });
    } catch (error) {
      const message = extractErrorMessage(error, 'Failed to sign in with Google.');
      setAuthError(message);
      toast.error(message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PublicLayout>
      <div className="mx-auto flex max-w-md flex-col justify-center px-4 py-16 sm:py-24">
        <div className="rounded-2xl border border-navy-800 bg-navy-900/90 p-8 shadow-2xl">
          <div className="flex flex-col items-center text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-felt-600/20 text-felt-400">
              <CircleDot className="h-7 w-7" aria-hidden="true" />
            </div>
            <h1 className="mt-4 text-2xl font-bold text-white">Sign in to CueSlot</h1>
            <p className="mt-2 text-sm text-slate-400">
              Use your Google account to book pool tables, manage reservations, or operate your venues.
            </p>
          </div>

          {authError && (
            <div
              role="alert"
              className="mt-6 flex items-start gap-2.5 rounded-xl border border-rose-500/40 bg-rose-950/30 p-3.5 text-sm text-rose-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
              <span>{authError}</span>
            </div>
          )}

          <div className="mt-8 flex flex-col items-center">
            {hasGoogleClientId ? (
              submitting ? (
                <LoadingSpinner label="Verifying Google session..." />
              ) : (
                <GoogleLogin
                  onSuccess={handleGoogleSuccess}
                  onError={() => {
                    const msg = 'Google sign-in popup failed or was cancelled.';
                    setAuthError(msg);
                    toast.error(msg);
                  }}
                  theme="filled_black"
                  size="large"
                  shape="pill"
                  text="continue_with"
                />
              )
            ) : (
              <div className="w-full rounded-xl border border-amber-500/30 bg-amber-950/20 p-4 text-left text-xs text-amber-200">
                <p className="font-semibold text-amber-100">
                  Google OAuth Client ID Not Configured
                </p>
                <p className="mt-1.5 leading-relaxed text-amber-200/80">
                  Set <code className="rounded bg-navy-950 px-1.5 py-0.5">VITE_GOOGLE_CLIENT_ID</code> in{' '}
                  <code className="rounded bg-navy-950 px-1.5 py-0.5">frontend/.env</code> and matching{' '}
                  <code className="rounded bg-navy-950 px-1.5 py-0.5">GOOGLE_CLIENT_ID</code> in your backend environment to enable Google Sign-In.
                </p>
              </div>
            )}
          </div>

          <div className="mt-8 flex items-center justify-center gap-2 border-t border-navy-800 pt-5 text-xs text-slate-400">
            <ShieldCheck className="h-4 w-4 text-felt-400" aria-hidden="true" />
            <span>Protected by verified Google Identity & JWT sessions</span>
          </div>
        </div>
      </div>
    </PublicLayout>
  );
}
