import axios from 'axios';
import { resolveApiBaseUrl } from '../utils/env';
import { extractErrorMessage } from '../utils/errorUtils';

export const API_BASE_URL = resolveApiBaseUrl(import.meta.env.VITE_API_URL, {
  isProd: import.meta.env.PROD,
});

export const TOKEN_STORAGE_KEY = 'pool_booking_jwt';

let onUnauthorizedCallback = null;

export function setUnauthorizedHandler(callback) {
  onUnauthorizedCallback = callback;
}

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

apiClient.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem(TOKEN_STORAGE_KEY);
    if (token) {
      config.headers = config.headers || {};
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error?.response?.status;
    const requestUrl = String(error?.config?.url || '');
    const isAuthLoginRequest =
      requestUrl.includes('/auth/google') || requestUrl.includes('/auth/login');

    if (status === 401 && !isAuthLoginRequest) {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
      if (typeof onUnauthorizedCallback === 'function') {
        onUnauthorizedCallback();
      }
    }

    error.userMessage = extractErrorMessage(error);
    return Promise.reject(error);
  }
);
