import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:5000',
        // Keep the browser's Host header. The API compares it with the request's Origin
        // header; rewriting it to localhost:5000 makes every login/register POST look cross-site.
        changeOrigin: false,
        xfwd: true,
      },
    },
  },
});
