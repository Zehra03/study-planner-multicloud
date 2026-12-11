import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  // http://localhost:5173/ is a registered redirect URI in Entra, so the port must not drift.
  server: { port: 5173, strictPort: true },
  build: {
    // MSAL + React make one ~500 kB chunk; that is expected for this app.
    chunkSizeWarningLimit: 700,
    rolldownOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        // MSAL v5 redirect bridge page (see src/redirect.js).
        redirect: resolve(import.meta.dirname, 'redirect.html'),
      },
    },
  },
});
