const DEV_DEFAULT_API_URL = 'http://localhost:8000/api';

function isLocalOrLoopbackHost(rawHostname) {
  const host = String(rawHostname || '')
    .toLowerCase()
    .replace(/^\[|\]$/g, '');

  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host === '0.0.0.0' ||
    host === '::' ||
    host === '::1'
  ) {
    return true;
  }

  // All IPv4 127.0.0.0/8 loopback addresses (including WHATWG-normalized forms)
  if (/^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host)) {
    return true;
  }

  // IPv4-mapped IPv6 loopback (::ffff:127.x.x.x or WHATWG-normalized ::ffff:7fxx:xxxx)
  if (/^::ffff:(?:127\.|7f[0-9a-f]{2}:)/i.test(host)) {
    return true;
  }

  return false;
}

const PLACEHOLDER_CLIENT_ID_PREFIXES = [
  'your-google-oauth-client-id',
  'your_google_client_id',
  'unconfigured-client-id',
  'placeholder',
  'change-me',
];

export function resolveApiBaseUrl(rawUrl, { isProd = false } = {}) {
  const trimmed = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!trimmed) {
    if (isProd) {
      throw new Error('VITE_API_URL is required in production and cannot be empty.');
    }
    return DEV_DEFAULT_API_URL;
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('VITE_API_URL must be a valid http(s) URL.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`VITE_API_URL must use http or https protocol (received ${parsed.protocol}).`);
  }

  if (isProd && parsed.protocol !== 'https:') {
    throw new Error('VITE_API_URL must use https in production builds.');
  }

  if (parsed.search || parsed.hash) {
    throw new Error('VITE_API_URL must not include query parameters or hash fragments.');
  }

  if (isProd && isLocalOrLoopbackHost(parsed.hostname)) {
    throw new Error('VITE_API_URL cannot point to localhost or a loopback address in production.');
  }

  let cleanPath = parsed.pathname.replace(/\/+$/, '');
  while (/(\/api){2,}/i.test(cleanPath)) {
    cleanPath = cleanPath.replace(/(\/api){2,}/gi, '/api');
  }
  if (!cleanPath) {
    cleanPath = '/api';
  }

  return `${parsed.origin}${cleanPath}`;
}

export function resolveGoogleClientId(rawClientId) {
  const trimmed = typeof rawClientId === 'string' ? rawClientId.trim() : '';
  if (!trimmed) {
    return null;
  }
  const lower = trimmed.toLowerCase();
  if (PLACEHOLDER_CLIENT_ID_PREFIXES.some((prefix) => lower.startsWith(prefix))) {
    return null;
  }
  return trimmed;
}
