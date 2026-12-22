import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createEventfyServer } from '../server/index.mjs';

const ROUTES = [
  '/',
  '/stories',
  '/stories/new',
  '/stories/story-saltmere',
  '/stories/story-saltmere/create-character',
  '/stories/story-saltmere/session',
  '/leaderboard',
  '/profile',
  '/faq',
  '/terms',
];

async function run() {
  const distDir = path.resolve('dist');
  const distAssets = await fs.readdir(path.join(distDir, 'assets'));

  // 1. Verify no secrets or legacy ad/tracker scripts in built client assets
  for (const file of distAssets) {
    if (!file.endsWith('.js') && !file.endsWith('.css')) continue;
    const text = await fs.readFile(path.join(distDir, 'assets', file), 'utf8');
    assert.ok(!text.includes('MISTRAL_API_KEY'), `Client asset ${file} must not contain MISTRAL_API_KEY`);
    assert.ok(!text.includes('googlesyndication'), `Client asset ${file} must not contain ad scripts`);
    assert.ok(!text.includes('rocket-metrics'), `Client asset ${file} must not contain tracker scripts`);
    assert.ok(!text.includes('VITE_SUPABASE'), `Client asset ${file} must not contain legacy Supabase keys`);
  }

  // 2. Verify all 10 SPA routes serve index.html cleanly from the loopback server
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'eventfy-smoke-'));
  const { server } = await createEventfyServer({ dataDir });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    for (const route of ROUTES) {
      const res = await fetch(`${base}${route}`);
      assert.equal(res.status, 200, `Route ${route} should return 200`);
      const html = await res.text();
      assert.ok(html.includes('Eventfy'), `Route ${route} HTML should include Eventfy title`);
      assert.ok(html.includes('id="root"'), `Route ${route} HTML should include root mount`);
    }

    // 3. Verify seeded stories endpoint & privacy denial on unauthenticated direct link
    const pub = await fetch(`${base}/api/stories`);
    assert.equal(pub.status, 200);
    const pubData = await pub.json();
    assert.ok(pubData.stories.some((s) => s.id === 'story-saltmere'));
    assert.ok(!pubData.stories.some((s) => s.id === 'story-salt-vault'), 'Private seeded story must be hidden');

    const priv = await fetch(`${base}/api/stories/story-salt-vault`);
    assert.equal(priv.status, 403, 'Private seeded story must return 403 on direct link');

    console.log(`PASS: All ${ROUTES.length} SPA routes, client asset secret scan, and seeded privacy checks passed.`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(dataDir, { recursive: true, force: true });
  }
}

run().catch((err) => {
  console.error('SMOKE TEST FAILED:', err);
  process.exit(1);
});
