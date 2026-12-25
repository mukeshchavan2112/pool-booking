import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { GoogleLogin } from '@react-oauth/google';
import { AlertCircle, CheckCircle2, CircleDot, ShieldCheck } from 'lucide-react';
import toast from 'react-hot-toast';
import { Button } from '../../components/common/Button';
import { Input } from '../../components/common/Input';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { PasswordInput } from '../../components/common/PasswordInput';
import { useAuth } from '../../hooks/useAuth';
import { PublicLayout } from '../../layouts/PublicLayout';
import { validateEmailValue } from '../../utils/authValidation';
import { resolveGoogleClientId } from '../../utils/env';
import { extractErrorMessage } from '../../utils/errorUtils';
import { resolveSafeRedirectPath, sanitizeRedirectLocation } from '../../utils/redirectUtils';

export function LoginPage() {
  const googleClientId = resolveGoogleClientId(import.meta.env.VITE_GOOGLE_CLIENT_ID);
  const hasGoogleClientId = Boolean(googleClientId);
  const { isAuthenticated, isLoading, user, login, loginWithPassword } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [submittingPassword, setSubmittingPassword] = useState(false);
  const [submittingGoogle, setSubmittingGoogle] = useState(false);
  const [authError, setAuthError] = useState(null);
  const [showCredentialHint, setShowCredentialHint] = useState(false);

  const navigate = useNavigate();
  const location = useLocation();

  if (isLoading) {
    return <LoadingSpinner fullScreen label="Checking authentication..." />;
  }

  const safeFromLocation = sanitizeRedirectLocation(location.state?.from);
  const redirectFrom = safeFromLocation ? resolveSafeRedirectPath(safeFromLocation, null) : null;
  const statusNotice = location.state?.notice || null;

  if (isAuthenticated && user) {
    const defaultTarget =
      user.role === 'admin'
        ? '/admin'
        : user.role === 'owner'
        ? '/owner'
        : '/dashboard';
    return <Navigate to={redirectFrom || defaultTarget} replace />;
  }

  const getPostLoginPath = (loggedInUser) => {
    const fallbackPath =
      loggedInUser.role === 'admin'
        ? '/admin'
        : loggedInUser.role === 'owner'
        ? '/owner'
        : '/dashboard';
    return redirectFrom || fallbackPath;
  };

  const handlePasswordSubmit = async (event) => {
    event.preventDefault();
    const emailErr = validateEmailValue(email);
    const passwordErr = password ? null : 'Password is required.';
    if (emailErr || passwordErr) {
      setFieldErrors({ email: emailErr, password: passwordErr });
      return;
    }

    setFieldErrors({});
    setAuthError(null);
    setShowCredentialHint(false);
    setSubmittingPassword(true);

    try {
      const loggedInUser = await loginWithPassword({
        email: email.trim(),
        password,
      });
      toast.success(`Welcome back, ${loggedInUser.name}!`);
      navigate(getPostLoginPath(loggedInUser), { replace: true });
    } catch (error) {
      const status = error?.response?.status;
      const message = extractErrorMessage(error, 'Unable to sign in. Please check your credentials.');
      setAuthError(message);
      setShowCredentialHint(status === 401);
      toast.error(message);
    } finally {
      setSubmittingPassword(false);
    }
  };

  const handleGoogleSuccess = async (credentialResponse) => {
    const idToken = credentialResponse?.credential;
    if (!idToken) {
      setAuthError('Google login did not return an ID token.');
      return;
    }

    setSubmittingGoogle(true);
    setAuthError(null);
    setShowCredentialHint(false);
    try {
      const loggedInUser = await login(idToken);
      toast.success(`Welcome back, ${loggedInUser.name}!`);
      navigate(getPostLoginPath(loggedInUser), { replace: true });
    } catch (error) {
      const message = extractErrorMessage(error, 'Failed to sign in with Google.');
      setAuthError(message);
      toast.error(message);
    } finally {
      setSubmittingGoogle(false);
    }
  };

  const busy = submittingPassword || submittingGoogle;

  return (
    <PublicLayout>
      <div className="mx-auto flex max-w-md flex-col justify-center px-4 py-12 sm:py-16">
        <div className="rounded-2xl border border-navy-800 bg-navy-900/90 p-6 shadow-2xl sm:p-8">
          <div className="flex flex-col items-center text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-felt-600/20 text-felt-400">
              <CircleDot className="h-7 w-7" aria-hidden="true" />
            </div>
            <h1 className="mt-4 text-2xl font-bold text-white">Sign in to CueSlot</h1>
            <p className="mt-2 text-sm text-slate-400">
              Sign in with your email and password or continue with Google to manage bookings and venues.
            </p>
          </div>

          {statusNotice && !authError && (
            <div
              role="status"
              className="mt-6 flex items-start gap-2.5 rounded-xl border border-felt-500/40 bg-felt-950/30 p-3.5 text-sm text-felt-200"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-felt-400" aria-hidden="true" />
              <span>{statusNotice}</span>
            </div>
          )}

          {authError && (
            <div
              role="alert"
              className="mt-6 rounded-xl border border-rose-500/40 bg-rose-950/30 p-3.5 text-sm text-rose-200"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
                <span>{authError}</span>
              </div>
              {showCredentialHint && (
                <p className="mt-2 pl-6 text-xs text-rose-200/80">
                  Haven&apos;t verified your email yet or normally sign in with Google?{' '}
                  <Link
                    to="/verify-email"
                    className="font-medium text-felt-300 underline hover:text-felt-200"
                  >
                    Resend verification email
                  </Link>
                  .
                </p>
              )}
            </div>
          )}

          <form onSubmit={handlePasswordSubmit} className="mt-6 space-y-4" noValidate>
            <Input
              label="Email address"
              name="email"
              type="email"
              autoComplete="username"
              spellCheck={false}
              autoCorrect="off"
              autoCapitalize="none"
              enterKeyHint="next"
              required
              placeholder="you@example.com"
              value={email}
              error={fieldErrors.email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (fieldErrors.email) {
                  setFieldErrors((prev) => ({ ...prev, email: null }));
                }
              }}
              onBlur={() => {
                if (email) {
                  setFieldErrors((prev) => ({ ...prev, email: validateEmailValue(email) }));
                }
              }}
            />

            <div>
              <PasswordInput
                label="Password"
                name="password"
                autoComplete="current-password"
                enterKeyHint="done"
                required
                placeholder="Enter your password"
                value={password}
                error={fieldErrors.password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (fieldErrors.password) {
                    setFieldErrors((prev) => ({ ...prev, password: null }));
                  }
                }}
              />
              <div className="mt-2 flex justify-end">
                <Link
                  to="/forgot-password"
                  state={{ from: safeFromLocation }}
                  className="text-xs font-medium text-felt-400 hover:text-felt-300"
                >
                  Forgot password?
                </Link>
              </div>
            </div>

            <Button type="submit" loading={submittingPassword} disabled={busy} className="w-full">
              Sign in
            </Button>
          </form>

          <div className="my-6 flex items-center gap-3">
            <div className="h-px flex-1 bg-navy-800" />
            <span className="text-xs uppercase tracking-wider text-slate-500">or</span>
            <div className="h-px flex-1 bg-navy-800" />
          </div>

          <div className="flex flex-col items-center">
            {hasGoogleClientId ? (
              submittingGoogle ? (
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

          <p className="mt-6 text-center text-sm text-slate-400">
            New to CueSlot?{' '}
            <Link
              to="/signup"
              state={{ from: safeFromLocation }}
              className="font-medium text-felt-400 hover:text-felt-300"
            >
              Create an account
            </Link>
          </p>

          <div className="mt-6 flex items-center justify-center gap-2 border-t border-navy-800 pt-5 text-xs text-slate-400">
            <ShieldCheck className="h-4 w-4 text-felt-400" aria-hidden="true" />
            <span>Protected by verified identity & JWT sessions</span>
          </div>
        </div>
      </div>
    </PublicLayout>
  );
}
