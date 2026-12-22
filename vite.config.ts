import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// https://vitejs.dev/config/
export default defineConfig({
  server: { host: 'localhost', cors: false },
  plugins: [
    react(),
    {
      name: 'local-development-only',
      apply: (_, env) => env.command === 'serve' && !env.isPreview,
      configResolved({ server }) {
        // The CLI can override server.host. Keep the dev server off the LAN.
        if (server.host && !['localhost', '127.0.0.1', '::1'].includes(String(server.host))) {
          throw new Error('Use a loopback host for the Vite development server.');
        }
      },
    },
  ],
  optimizeDeps: {
    exclude: ['lucide-react'],
  },
});
