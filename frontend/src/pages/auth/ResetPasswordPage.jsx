import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertCircle, KeyRound } from 'lucide-react';
import toast from 'react-hot-toast';
import { authApi } from '../../api/authApi';
import { Button } from '../../components/common/Button';
import { PasswordInput } from '../../components/common/PasswordInput';
import { PublicLayout } from '../../layouts/PublicLayout';
import {
  MIN_PASSWORD_LENGTH,
  validateConfirmPasswordValue,
  validateNewPasswordValue,
} from '../../utils/authValidation';
import { extractErrorMessage } from '../../utils/errorUtils';

export function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const rawToken = (searchParams.get('token') || '').trim();
  const navigate = useNavigate();

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(null);

  const handleSubmit = async (event) => {
    event.preventDefault();
    const passErr = validateNewPasswordValue(newPassword);
    const confirmErr = validateConfirmPasswordValue(newPassword, confirmPassword);
    if (passErr || confirmErr) {
      setFieldErrors({ newPassword: passErr, confirmPassword: confirmErr });
      return;
    }

    setFieldErrors({});
    setSubmitError(null);
    setSubmitting(true);
    try {
      const response = await authApi.resetPassword({
        token: rawToken,
        newPassword,
      });
      const message =
        response?.message || 'Password has been reset successfully. You can now sign in.';
      toast.success('Password updated! Please sign in with your new password.');
      navigate('/login', { replace: true, state: { notice: message } });
    } catch (error) {
      const msg = extractErrorMessage(
        error,
        'Unable to reset password. The reset link may be invalid or expired.'
      );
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
            <h1 className="mt-4 text-2xl font-bold text-white">Reset your password</h1>
            <p className="mt-2 text-sm text-slate-400">
              Choose a strong new password for your CueSlot account.
            </p>
          </div>

          {!rawToken ? (
            <div className="mt-6 space-y-4">
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-rose-500/40 bg-rose-950/30 p-4 text-sm text-rose-200"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
                <span>Missing password reset token. Please request a new password reset link.</span>
              </div>
              <Link to="/forgot-password" className="block">
                <Button className="w-full">Request a new reset link</Button>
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

              <PasswordInput
                label="New password"
                name="new-password"
                autoComplete="new-password"
                enterKeyHint="next"
                required
                minLength={MIN_PASSWORD_LENGTH}
                helperText={`Use at least ${MIN_PASSWORD_LENGTH} characters.`}
                placeholder="Enter a new password"
                value={newPassword}
                error={fieldErrors.newPassword}
                onChange={(e) => {
                  const val = e.target.value;
                  setNewPassword(val);
                  if (fieldErrors.newPassword && !validateNewPasswordValue(val)) {
                    setFieldErrors((prev) => ({ ...prev, newPassword: null }));
                  }
                }}
                onBlur={() => {
                  if (newPassword) {
                    setFieldErrors((prev) => ({
                      ...prev,
                      newPassword: validateNewPasswordValue(newPassword),
                    }));
                  }
                }}
              />

              <PasswordInput
                label="Confirm new password"
                name="confirm-new-password"
                autoComplete="new-password"
                enterKeyHint="done"
                required
                placeholder="Confirm your new password"
                value={confirmPassword}
                error={fieldErrors.confirmPassword}
                onChange={(e) => {
                  const val = e.target.value;
                  setConfirmPassword(val);
                  if (fieldErrors.confirmPassword && val === newPassword) {
                    setFieldErrors((prev) => ({ ...prev, confirmPassword: null }));
                  }
                }}
                onBlur={() => {
                  if (confirmPassword) {
                    setFieldErrors((prev) => ({
                      ...prev,
                      confirmPassword: validateConfirmPasswordValue(newPassword, confirmPassword),
                    }));
                  }
                }}
              />

              <Button type="submit" loading={submitting} className="w-full">
                Reset password
              </Button>
            </form>
          )}

          <p className="mt-6 text-center text-sm text-slate-400">
            <Link to="/login" className="font-medium text-felt-400 hover:text-felt-300">
              Back to Sign In
            </Link>
          </p>
        </div>
      </div>
    </PublicLayout>
  );
}
