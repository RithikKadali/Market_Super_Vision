import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Allow the proxy target to be overridden so the dev server can run on the LAN
// while still talking to the API on the same host machine.
const API_TARGET = process.env.VITE_API_TARGET || 'http://localhost:5174';

export default defineConfig({
  plugins: [react()],
  server: {
    host: true, // listen on 0.0.0.0 so other devices on the LAN can connect
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': API_TARGET,
    },
  },
});
