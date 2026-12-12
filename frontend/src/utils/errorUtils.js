import axios from 'axios';

export function isRequestCanceled(error) {
  return (
    axios.isCancel(error) ||
    error?.code === 'ERR_CANCELED' ||
    error?.name === 'CanceledError'
  );
}

export function extractErrorMessage(
  error,
  fallback = 'Something went wrong. Please try again.'
) {
  if (!error) return fallback;

  const detail = error?.response?.data?.detail;

  if (typeof detail === 'string' && detail.trim()) {
    return detail;
  }

  if (Array.isArray(detail) && detail.length > 0) {
    const messages = detail
      .map((item) => {
        if (typeof item === 'string') return item;
        if (item?.msg) {
          return String(item.msg).replace(/^Value error,\s*/i, '');
        }
        return null;
      })
      .filter(Boolean);
    if (messages.length > 0) {
      return messages.join(' ');
    }
  }

  if (!error.response && error.message) {
    return 'Unable to reach the server. Please verify the backend is running.';
  }

  return fallback;
}
