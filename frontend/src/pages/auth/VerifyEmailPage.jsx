import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Mail } from 'lucide-react';
import toast from 'react-hot-toast';
import { authApi } from '../../api/authApi';
import { Button } from '../../components/common/Button';
import { Input } from '../../components/common/Input';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { PublicLayout } from '../../layouts/PublicLayout';
import { validateEmailValue } from '../../utils/authValidation';
import { extractErrorMessage } from '../../utils/errorUtils';

export function VerifyEmailPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const rawToken = (searchParams.get('token') || '').trim();
  const pendingVerificationRef = useRef({ token: null, promise: null });

  const [status, setStatus] = useState(() => (rawToken ? 'verifying' : 'no-token'));
  const [statusMessage, setStatusMessage] = useState('');

  const [resendEmail, setResendEmail] = useState('');
  const [emailError, setEmailError] = useState(null);
  const [resending, setResending] = useState(false);
  const [resendFeedback, setResendFeedback] = useState(null);
  const [resendError, setResendError] = useState(null);

  useEffect(() => {
    if (!rawToken) {
      setStatus((prev) => (prev === 'success' ? 'success' : 'no-token'));
      return undefined;
    }

    let active = true;
    setStatus('verifying');

    if (pendingVerificationRef.current.token !== rawToken) {
      pendingVerificationRef.current = {
        token: rawToken,
        promise: authApi.verifyEmail(rawToken),
      };
    }

    pendingVerificationRef.current.promise
      .then((res) => {
        if (!active) return;
        setStatus('success');
        setStatusMessage(res?.message || 'Email verified successfully. You can now sign in.');
        navigate('/verify-email', { replace: true });
      })
      .catch((error) => {
        if (!active) return;
        setStatus('error');
        setStatusMessage(
          extractErrorMessage(error, 'This verification link is invalid or has expired.')
        );
      });

    return () => {
      active = false;
    };
  }, [rawToken, navigate]);

  const handleResend = async (event) => {
    event.preventDefault();
    const validationErr = validateEmailValue(resendEmail);
    if (validationErr) {
      setEmailError(validationErr);
      return;
    }

    setEmailError(null);
    setResendError(null);
    setResendFeedback(null);
    setResending(true);
    try {
      const response = await authApi.resendVerification(resendEmail.trim());
      const message =
        response?.message ||
        'If an unverified account exists for that email, a verification link has been sent.';
      setResendFeedback(message);
      toast.success('Verification request processed.');
    } catch (error) {
      const msg = extractErrorMessage(error, 'Unable to send verification email right now.');
      setResendError(msg);
      toast.error(msg);
    } finally {
      setResending(false);
    }
  };

  return (
    <PublicLayout>
      <div className="mx-auto flex max-w-md flex-col justify-center px-4 py-12 sm:py-16">
        <div className="rounded-2xl border border-navy-800 bg-navy-900/90 p-6 shadow-2xl sm:p-8">
          <div className="flex flex-col items-center text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-felt-600/20 text-felt-400">
              <Mail className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="mt-4 text-2xl font-bold text-white">Email Verification</h1>
          </div>

          {status === 'verifying' && (
            <div className="mt-6">
              <LoadingSpinner label="Verifying your email address..." />
            </div>
          )}

          {status === 'success' && (
            <div
              role="status"
              className="mt-6 space-y-4 rounded-xl border border-felt-500/40 bg-felt-950/30 p-5 text-sm text-felt-100"
            >
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-felt-400" aria-hidden="true" />
                <span>{statusMessage}</span>
              </div>
              <Link to="/login" state={{ notice: statusMessage }} className="block">
                <Button className="w-full">Continue to Sign In</Button>
              </Link>
            </div>
          )}

          {(status === 'error' || status === 'no-token') && (
            <div className="mt-6 space-y-6">
              {status === 'error' ? (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-rose-500/40 bg-rose-950/30 p-4 text-sm text-rose-200"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
                  <span>{statusMessage}</span>
                </div>
              ) : (
                <p className="text-center text-sm text-slate-300">
                  Enter your email address below to receive a fresh verification link.
                </p>
              )}

              <form onSubmit={handleResend} className="space-y-4" noValidate>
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
                  value={resendEmail}
                  error={emailError}
                  onChange={(e) => {
                    setResendEmail(e.target.value);
                    if (emailError) setEmailError(null);
                  }}
                />

                {resendError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-lg border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-200"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
                    <span>{resendError}</span>
                  </div>
                )}

                {resendFeedback && (
                  <div
                    role="status"
                    className="flex items-start gap-2 rounded-lg border border-felt-500/40 bg-felt-950/30 p-3 text-xs text-felt-200"
                  >
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-felt-400" aria-hidden="true" />
                    <span>{resendFeedback}</span>
                  </div>
                )}

                <Button type="submit" loading={resending} className="w-full">
                  Resend verification email
                </Button>
              </form>

              <div className="border-t border-navy-800 pt-4 text-center">
                <Link to="/login" className="text-sm font-medium text-felt-400 hover:text-felt-300">
                  Back to Sign In
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>
    </PublicLayout>
  );
}
