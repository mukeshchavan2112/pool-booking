import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { resolveApiBaseUrl } from './src/utils/env.js';

export default defineConfig(({ command, mode }) => {
  const fileEnv = loadEnv(mode, process.cwd(), '');

  if (command === 'build' && mode === 'production') {
    const rawApiUrl = process.env.VITE_API_URL ?? fileEnv.VITE_API_URL;
    resolveApiBaseUrl(rawApiUrl, { isProd: true });
  }

  return {
    plugins: [react()],
    server: {
      port: 5173,
    },
    test: {
      environment: 'jsdom',
      globals: true,
      setupFiles: './src/test/setup.js',
    },
  };
});
