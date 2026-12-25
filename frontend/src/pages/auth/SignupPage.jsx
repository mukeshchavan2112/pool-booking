import { useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { AlertCircle, CheckCircle2, CircleDot, MailCheck } from 'lucide-react';
import toast from 'react-hot-toast';
import { authApi } from '../../api/authApi';
import { Button } from '../../components/common/Button';
import { Input } from '../../components/common/Input';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { PasswordInput } from '../../components/common/PasswordInput';
import { useAuth } from '../../hooks/useAuth';
import { PublicLayout } from '../../layouts/PublicLayout';
import {
  MIN_PASSWORD_LENGTH,
  validateConfirmPasswordValue,
  validateEmailValue,
  validateFullNameValue,
  validateNewPasswordValue,
} from '../../utils/authValidation';
import { extractErrorMessage } from '../../utils/errorUtils';
import { sanitizeRedirectLocation } from '../../utils/redirectUtils';

export function SignupPage() {
  const { isAuthenticated, isLoading, user } = useAuth();
  const location = useLocation();
  const fromLocation = sanitizeRedirectLocation(location.state?.from);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(null);
  const [submittedMessage, setSubmittedMessage] = useState(null);

  if (isLoading) {
    return <LoadingSpinner fullScreen label="Checking authentication..." />;
  }

  if (isAuthenticated && user) {
    const fallback =
      user.role === 'admin'
        ? '/admin'
        : user.role === 'owner'
        ? '/owner'
        : '/dashboard';
    return <Navigate to={fallback} replace />;
  }

  const validateAll = () => {
    const nextErrors = {
      name: validateFullNameValue(name),
      email: validateEmailValue(email),
      password: validateNewPasswordValue(password),
      confirmPassword: validateConfirmPasswordValue(password, confirmPassword),
    };
    setFieldErrors(nextErrors);
    return !Object.values(nextErrors).some(Boolean);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSubmitError(null);
    if (!validateAll()) return;

    setSubmitting(true);
    try {
      const response = await authApi.signup({
        name: name.trim(),
        email: email.trim(),
        password,
      });
      const message =
        response?.message ||
        'If this email is eligible, a verification link has been sent. Please check your inbox.';
      setSubmittedMessage(message);
      setPassword('');
      setConfirmPassword('');
      toast.success('Please check your email inbox.');
    } catch (error) {
      const msg = extractErrorMessage(error, 'Unable to complete signup. Please try again.');
      setSubmitError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PublicLayout>
      <div className="mx-auto flex max-w-md flex-col justify-center px-4 py-12 sm:py-16">
        <div className="rounded-2xl border border-navy-800 bg-navy-900/90 p-6 shadow-2xl sm:p-8">
          <div className="flex flex-col items-center text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-felt-600/20 text-felt-400">
              <CircleDot className="h-7 w-7" aria-hidden="true" />
            </div>
            <h1 className="mt-4 text-2xl font-bold text-white">Create your CueSlot account</h1>
            <p className="mt-2 text-sm text-slate-400">
              Sign up as a player to book pool tables and manage your reservations.
            </p>
          </div>

          {submittedMessage ? (
            <div
              role="status"
              className="mt-6 space-y-4 rounded-xl border border-felt-500/40 bg-felt-950/30 p-5 text-sm text-felt-100"
            >
              <div className="flex items-start gap-3">
                <MailCheck className="mt-0.5 h-5 w-5 shrink-0 text-felt-400" aria-hidden="true" />
                <div className="space-y-1.5">
                  <p className="font-semibold text-white">Check your inbox</p>
                  <p className="text-slate-200">{submittedMessage}</p>
                </div>
              </div>
              <div className="flex flex-col gap-2 pt-2 sm:flex-row">
                <Link to="/login" state={{ from: fromLocation }} className="flex-1">
                  <Button variant="secondary" className="w-full">
                    Go to Sign In
                  </Button>
                </Link>
                <Link to="/verify-email" className="flex-1">
                  <Button variant="ghost" className="w-full">
                    Resend verification
                  </Button>
                </Link>
              </div>
            </div>
          ) : (
            <>
              {submitError && (
                <div
                  role="alert"
                  className="mt-6 flex items-start gap-2.5 rounded-xl border border-rose-500/40 bg-rose-950/30 p-3.5 text-sm text-rose-200"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
                  <span>{submitError}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
                <Input
                  label="Full name"
                  name="name"
                  type="text"
                  autoComplete="name"
                  enterKeyHint="next"
                  maxLength={120}
                  required
                  placeholder="Alex Mercer"
                  value={name}
                  error={fieldErrors.name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (fieldErrors.name) {
                      setFieldErrors((prev) => ({ ...prev, name: null }));
                    }
                  }}
                  onBlur={() => {
                    if (name) {
                      setFieldErrors((prev) => ({ ...prev, name: validateFullNameValue(name) }));
                    }
                  }}
                />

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

                <PasswordInput
                  label="Password"
                  name="new-password"
                  autoComplete="new-password"
                  enterKeyHint="next"
                  required
                  minLength={MIN_PASSWORD_LENGTH}
                  helperText={`Use at least ${MIN_PASSWORD_LENGTH} characters.`}
                  placeholder="Create a strong password"
                  value={password}
                  error={fieldErrors.password}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setPassword(nextVal);
                    if (fieldErrors.password || fieldErrors.confirmPassword) {
                      setFieldErrors((prev) => ({
                        ...prev,
                        password: validateNewPasswordValue(nextVal) ? prev.password : null,
                        confirmPassword:
                          confirmPassword && nextVal === confirmPassword ? null : prev.confirmPassword,
                      }));
                    }
                  }}
                  onBlur={() => {
                    if (password) {
                      setFieldErrors((prev) => ({
                        ...prev,
                        password: validateNewPasswordValue(password),
                      }));
                    }
                  }}
                />

                <PasswordInput
                  label="Confirm password"
                  name="confirm-password"
                  autoComplete="new-password"
                  enterKeyHint="done"
                  required
                  placeholder="Re-enter your password"
                  value={confirmPassword}
                  error={fieldErrors.confirmPassword}
                  onChange={(e) => {
                    const nextConfirm = e.target.value;
                    setConfirmPassword(nextConfirm);
                    if (fieldErrors.confirmPassword && nextConfirm === password) {
                      setFieldErrors((prev) => ({ ...prev, confirmPassword: null }));
                    }
                  }}
                  onBlur={() => {
                    if (confirmPassword) {
                      setFieldErrors((prev) => ({
                        ...prev,
                        confirmPassword: validateConfirmPasswordValue(password, confirmPassword),
                      }));
                    }
                  }}
                />

                <Button type="submit" loading={submitting} className="w-full">
                  Create account
                </Button>
              </form>
            </>
          )}

          <p className="mt-6 text-center text-sm text-slate-400">
            Already have an account?{' '}
            <Link
              to="/login"
              state={{ from: fromLocation }}
              className="font-medium text-felt-400 hover:text-felt-300"
            >
              Sign in
            </Link>
          </p>

          <div className="mt-5 flex items-center justify-center gap-2 border-t border-navy-800 pt-4 text-xs text-slate-500">
            <CheckCircle2 className="h-4 w-4 text-felt-500" aria-hidden="true" />
            <span>Need to host venues later? Upgrade anytime from your Player Dashboard.</span>
          </div>
        </div>
      </div>
    </PublicLayout>
  );
}
