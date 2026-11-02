// Serves the frontend for the UI project on the QA ports, proxying /api to the QA API instead of :4000.
// The client's own vite.config.ts is not touched.
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { clientDir, QA_API_PORT, QA_WEB_PORT } from './scripts/paths.mjs';

export default defineConfig({
  root: clientDir(),
  plugins: [react()],
  cacheDir: new URL('./.run/vite-cache', import.meta.url).pathname,
  server: {
    port: QA_WEB_PORT,
    strictPort: true,
    host: '127.0.0.1',
    proxy: { '/api': `http://127.0.0.1:${QA_API_PORT}` },
  },
});
