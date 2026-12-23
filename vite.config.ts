import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  envPrefix: ['VITE_SUPABASE_URL','VITE_SUPABASE_ANON_KEY','VITE_IMAGE_PROMPT_MAX_CHARS','VITE_DEFAULT_CHARACTER_IMAGE','VITE_INVITE_CODE_MODE'],
  server: {
    host: '127.0.0.1',
    port: 5173,
    cors: false,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:4173',
        changeOrigin: false,
      },
    },
  },
  plugins: [
    react(),
    {
      name: 'loopback-only-guard',
      apply: (_, env) => env.command === 'serve' && !env.isPreview,
      configResolved({ server }) {
        if (server.host && !['localhost', '127.0.0.1', '::1'].includes(String(server.host))) {
          throw new Error('Use a loopback host for the Eventfy development server.');
        }
      },
    },
  ],
  optimizeDeps: {
    exclude: ['lucide-react'],
  },
});
