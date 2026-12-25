import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { AlertCircle, CheckCircle2, KeyRound } from 'lucide-react';
import toast from 'react-hot-toast';
import { authApi } from '../../api/authApi';
import { Button } from '../../components/common/Button';
import { Input } from '../../components/common/Input';
import { PublicLayout } from '../../layouts/PublicLayout';
import { validateEmailValue } from '../../utils/authValidation';
import { extractErrorMessage } from '../../utils/errorUtils';
import { sanitizeRedirectLocation } from '../../utils/redirectUtils';

export function ForgotPasswordPage() {
  const location = useLocation();
  const fromLocation = sanitizeRedirectLocation(location.state?.from);

  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(null);
  const [successMessage, setSuccessMessage] = useState(null);

  const handleSubmit = async (event) => {
    event.preventDefault();
    const err = validateEmailValue(email);
    if (err) {
      setEmailError(err);
      return;
    }

    setEmailError(null);
    setSubmitError(null);
    setSubmitting(true);
    try {
      const response = await authApi.forgotPassword(email.trim());
      const message =
        response?.message ||
        'If an eligible account exists for that email, a password reset link has been sent.';
      setSuccessMessage(message);
      toast.success('Reset instructions sent if eligible.');
    } catch (error) {
      const msg = extractErrorMessage(error, 'Unable to process password reset request.');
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
              <KeyRound className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="mt-4 text-2xl font-bold text-white">Forgot your password?</h1>
            <p className="mt-2 text-sm text-slate-400">
              Enter your email address and we&apos;ll send a reset link if your account has password login enabled.
            </p>
          </div>

          {successMessage ? (
            <div
              role="status"
              className="mt-6 space-y-4 rounded-xl border border-felt-500/40 bg-felt-950/30 p-5 text-sm text-felt-100"
            >
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-felt-400" aria-hidden="true" />
                <span>{successMessage}</span>
              </div>
              <Link to="/login" state={{ from: fromLocation }} className="block">
                <Button variant="secondary" className="w-full">
                  Return to Sign In
                </Button>
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
              {submitError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-rose-500/40 bg-rose-950/30 p-3.5 text-sm text-rose-200"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
                  <span>{submitError}</span>
                </div>
              )}

              <Input
                label="Email address"
                name="email"
                type="email"
                autoComplete="username"
                spellCheck={false}
                autoCorrect="off"
                autoCapitalize="none"
                required
                placeholder="you@example.com"
                value={email}
                error={emailError}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (emailError) setEmailError(null);
                }}
              />

              <Button type="submit" loading={submitting} className="w-full">
                Send reset link
              </Button>
            </form>
          )}

          <p className="mt-6 text-center text-sm text-slate-400">
            Remembered your password?{' '}
            <Link
              to="/login"
              state={{ from: fromLocation }}
              className="font-medium text-felt-400 hover:text-felt-300"
            >
              Back to Sign In
            </Link>
          </p>
        </div>
      </div>
    </PublicLayout>
  );
}
