// Run from the project root with node scripts/test-functional.mjs.
import { build, resolveConfig } from 'vite';
import { mkdtempSync, rmSync } from 'node:fs';
import assert from 'node:assert/strict';
process.env.NODE_ENV = 'production';
const dir = mkdtempSync('./.regression-');
try {
  for (const host of ['localhost', '127.0.0.1', '::1']) {
    const config = await resolveConfig({
      server: {
        host
      }
    }, 'serve');
    assert.equal(config.server.cors, false);
  }
  for (const host of [true, '0.0.0.0', '::', '192.168.1.5']) {
    await assert.rejects(resolveConfig({
      server: {
        host
      }
    }, 'serve'), /loopback/);
  }
  await resolveConfig({
    server: {
      host: true
    }
  }, 'serve', 'production', 'production', true);
  console.log('PASS Vite dev host restrictions and preview configuration');
  await build({
    esbuild: {
      jsx: 'automatic'
    },
    configFile: false,
    envFile: false,
    logLevel: 'error',
    define: {
      'import.meta.env.VITE_SUPABASE_URL': '"https://test.invalid"',
      'import.meta.env.VITE_SUPABASE_ANON_KEY': '"test"',
      'import.meta.env.VITE_USE_MOCK_LLM': '"true"'
    },
    build: {
      target: 'esnext',
      ssr: 'scripts/functional.jsx',
      outDir: dir,
      rollupOptions: {
        output: {
          entryFileNames: 'test.mjs'
        }
      }
    }
  });
  globalThis.fetch = (...args) => globalThis.mockFetch(...args);
  await import('../' + dir + '/test.mjs');
} finally {
  rmSync(dir, {
    recursive: true,
    force: true
  });
}
