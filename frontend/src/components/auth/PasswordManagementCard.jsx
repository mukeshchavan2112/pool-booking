import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2, KeyRound, ShieldCheck } from 'lucide-react';
import toast from 'react-hot-toast';
import { authApi } from '../../api/authApi';
import { useAuth } from '../../hooks/useAuth';
import {
  MIN_PASSWORD_LENGTH,
  validateConfirmPasswordValue,
  validateNewPasswordValue,
} from '../../utils/authValidation';
import { extractErrorMessage } from '../../utils/errorUtils';
import { Button } from '../common/Button';
import { PasswordInput } from '../common/PasswordInput';

export function PasswordManagementCard() {
  const { user, refreshUser, logout } = useAuth();
  const navigate = useNavigate();

  const hasPassword = Boolean(user?.has_password);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(null);
  const [successMessage, setSuccessMessage] = useState(null);

  const handleSubmit = async (event) => {
    event.preventDefault();
    const errors = {
      currentPassword:
        hasPassword && !currentPassword ? 'Current password is required.' : null,
      newPassword: validateNewPasswordValue(newPassword),
      confirmPassword: validateConfirmPasswordValue(newPassword, confirmPassword),
    };
    if (Object.values(errors).some(Boolean)) {
      setFieldErrors(errors);
      return;
    }

    setFieldErrors({});
    setSubmitError(null);
    setSuccessMessage(null);
    setSubmitting(true);

    try {
      const response = await authApi.setOrChangePassword({
        currentPassword: hasPassword ? currentPassword : null,
        newPassword,
      });

      if (hasPassword) {
        const notice =
          'Your password has been updated and active sessions were signed out. Please sign in with your new password.';
        toast.success('Password updated. Please sign in again.');
        navigate('/login', { replace: true, state: { notice } });
        logout();
        return;
      }

      await refreshUser();
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      const msg =
        response?.message ||
        'Password added successfully. You can now sign in with email & password or Google.';
      setSuccessMessage(msg);
      toast.success('Password added to your account!');
    } catch (error) {
      const msg = extractErrorMessage(
        error,
        'Unable to update password. Please verify your inputs.'
      );
      setSubmitError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="rounded-2xl border border-navy-800 bg-navy-900/80 p-6 sm:p-8">
      <div className="flex flex-col gap-3 border-b border-navy-800 pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-felt-600/20 text-felt-400">
            <KeyRound className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-white">
              {hasPassword ? 'Change Password' : 'Add Password Login'}
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              {hasPassword
                ? 'Update your password. For security, all existing sessions will be signed out afterward.'
                : 'Your account currently signs in with Google. Add a password so you can also sign in with your email address.'}
            </p>
          </div>
        </div>
        <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-navy-700 bg-navy-850 px-3 py-1 text-xs font-medium text-slate-300">
          <ShieldCheck className="h-3.5 w-3.5 text-felt-400" aria-hidden="true" />
          {hasPassword ? 'Password + Google enabled' : 'Google sign-in only'}
        </span>
      </div>

      {successMessage && (
        <div
          role="status"
          className="mt-5 flex items-start gap-2.5 rounded-xl border border-felt-500/40 bg-felt-950/30 p-3.5 text-sm text-felt-200"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-felt-400" aria-hidden="true" />
          <span>{successMessage}</span>
        </div>
      )}

      {submitError && (
        <div
          role="alert"
          className="mt-5 flex items-start gap-2.5 rounded-xl border border-rose-500/40 bg-rose-950/30 p-3.5 text-sm text-rose-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
          <span>{submitError}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-6 max-w-md space-y-4" noValidate>
        {hasPassword && (
          <PasswordInput
            label="Current password"
            name="current-password"
            autoComplete="current-password"
            enterKeyHint="next"
            required
            placeholder="Enter your current password"
            value={currentPassword}
            error={fieldErrors.currentPassword}
            onChange={(e) => {
              setCurrentPassword(e.target.value);
              if (fieldErrors.currentPassword) {
                setFieldErrors((prev) => ({ ...prev, currentPassword: null }));
              }
            }}
          />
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
          placeholder="Re-enter your new password"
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

        <div className="pt-2">
          <Button type="submit" loading={submitting}>
            {hasPassword ? 'Update Password' : 'Add Password'}
          </Button>
        </div>
      </form>
    </section>
  );
}
