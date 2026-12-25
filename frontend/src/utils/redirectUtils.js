const AUTH_ONLY_PATHS = new Set([
  '/login',
  '/signup',
  '/verify-email',
  '/forgot-password',
  '/reset-password',
]);

// Match ASCII C0/DEL control characters cleanly.
// eslint-disable-next-line no-control-regex
const CONTROL_CHAR_PATTERN = /[\u0000-\u001F\u007F]/;

export function isSafeInternalPath(candidate) {
  if (typeof candidate !== 'string' || !candidate) {
    return false;
  }
  if (CONTROL_CHAR_PATTERN.test(candidate) || candidate.includes('\\')) {
    return false;
  }
  if (!candidate.startsWith('/') || candidate.startsWith('//')) {
    return false;
  }

  try {
    const base = 'https://cueslot.local';
    const parsed = new URL(candidate, base);
    if (parsed.origin !== base) {
      return false;
    }
    if (!parsed.pathname.startsWith('/') || parsed.pathname.startsWith('//')) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function sanitizeRedirectLocation(fromLocation) {
  if (!fromLocation || typeof fromLocation !== 'object') {
    return null;
  }
  const pathname = typeof fromLocation.pathname === 'string' ? fromLocation.pathname : '';
  const search = typeof fromLocation.search === 'string' ? fromLocation.search : '';
  const hash = typeof fromLocation.hash === 'string' ? fromLocation.hash : '';

  if (!pathname || !isSafeInternalPath(pathname)) {
    return null;
  }
  if (CONTROL_CHAR_PATTERN.test(search) || CONTROL_CHAR_PATTERN.test(hash)) {
    return null;
  }
  if (search && !search.startsWith('?')) {
    return null;
  }
  if (hash && !hash.startsWith('#')) {
    return null;
  }

  const combined = `${pathname}${search}${hash}`;
  if (!isSafeInternalPath(combined)) {
    return null;
  }
  if (AUTH_ONLY_PATHS.has(pathname)) {
    return null;
  }

  return { pathname, search, hash };
}

export function resolveSafeRedirectPath(fromLocation, fallback = '/dashboard') {
  if (typeof fromLocation === 'string') {
    if (!isSafeInternalPath(fromLocation)) {
      return fallback;
    }
    try {
      const parsed = new URL(fromLocation, 'https://cueslot.local');
      if (AUTH_ONLY_PATHS.has(parsed.pathname)) {
        return fallback;
      }
      return `${parsed.pathname}${parsed.search}${parsed.hash}`;
    } catch {
      return fallback;
    }
  }

  const sanitized = sanitizeRedirectLocation(fromLocation);
  if (!sanitized) {
    return fallback;
  }
  return `${sanitized.pathname}${sanitized.search}${sanitized.hash}`;
}
