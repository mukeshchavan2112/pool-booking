export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 128;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateEmailValue(email) {
  const cleaned = (email || '').trim();
  if (!cleaned) return 'Email address is required.';
  if (!EMAIL_PATTERN.test(cleaned)) return 'Enter a valid email address.';
  return null;
}

export function validateFullNameValue(name) {
  const cleaned = (name || '').trim();
  if (!cleaned) return 'Full name is required.';
  if (cleaned.length > 120) return 'Full name must be 120 characters or fewer.';
  return null;
}

export function validateNewPasswordValue(password) {
  if (!password || !password.trim()) {
    return 'Password cannot be blank.';
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    return `Password must be ${MAX_PASSWORD_LENGTH} characters or fewer.`;
  }
  return null;
}

export function validateConfirmPasswordValue(password, confirmPassword) {
  if (!confirmPassword) return 'Please confirm your password.';
  if (password !== confirmPassword) return 'Passwords do not match.';
  return null;
}
