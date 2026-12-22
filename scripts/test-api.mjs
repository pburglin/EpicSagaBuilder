import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createEventfyServer } from '../server/index.mjs';

async function startServer(dataDir) {
  const { server } = await createEventfyServer({ dataDir, allowTestHeaders: true });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return {
    baseUrl,
    close: () => new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))),
  };
}

function makeClient(getBaseUrl) {
  let token = null;
  return {
    setToken: (t) => { token = t; },
    async req(pathname, options = {}) {
      const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
      if (token) headers['X-Eventfy-Session'] = token;
      const res = await fetch(`${getBaseUrl()}${pathname}`, { ...options, headers });
      const data = await res.json().catch(() => ({}));
      return { status: res.status, data };
    },
  };
}

async function run() {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'eventfy-test-'));
  let srv = await startServer(dataDir);
  const results = [];
  const check = (name) => results.push(`PASS: ${name}`);

  try {
    const elara = makeClient(() => srv.baseUrl);
    const thorne = makeClient(() => srv.baseUrl);
    const mira = makeClient(() => srv.baseUrl);

    // 1. Health & demo accounts
    const health = await elara.req('/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.data.ok, true);
    assert.equal(health.data.imageServiceEnabled, false);
    check('health & image service off by default');

    // 2. Two+ isolated demo identities
    const authE = await elara.req('/api/auth/demo', { method: 'POST', body: JSON.stringify({ handle: 'elara' }) });
    const authT = await thorne.req('/api/auth/demo', { method: 'POST', body: JSON.stringify({ handle: 'thorne' }) });
    const authM = await mira.req('/api/auth/demo', { method: 'POST', body: JSON.stringify({ handle: 'mira' }) });
    assert.equal(authE.status, 200);
    assert.equal(authT.status, 200);
    assert.equal(authM.status, 200);
    elara.setToken(authE.data.token);
    thorne.setToken(authT.data.token);
    mira.setToken(authM.data.token);
    check('isolated demo identities');

    // 3. Create public story (capacity 2)
    const created = await elara.req('/api/stories', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Test Chronicle of the Clockwork Weir',
        premise: 'A brass river-gate stalls each dawn until two witnesses agree on the hour.',
        mainQuest: 'Reset the brass spillway gear before the barge market floods.',
        tone: 'Clockwork Mystery',
        theme: 'river',
        maxPlayers: 2,
        isPrivate: false,
      }),
    });
    assert.equal(created.status, 201);
    const storyId = created.data.story.id;
    check('create public story');

    // 4. Join atomically: host joins own story, duplicate blocked, second joins, third blocked by capacity
    const j1 = await elara.req(`/api/stories/${storyId}/characters`, {
      method: 'POST',
      body: JSON.stringify({ name: 'Elara Test', ancestry: 'Human', roleClass: 'Engineer', motivation: 'Keep the weir steady' }),
    });
    assert.equal(j1.status, 201);

    const jDup = await elara.req(`/api/stories/${storyId}/characters`, {
      method: 'POST',
      body: JSON.stringify({ name: 'Duplicate Hero', ancestry: 'Elf', roleClass: 'Scout' }),
    });
    assert.equal(jDup.status, 409);

    const j2 = await thorne.req(`/api/stories/${storyId}/characters`, {
      method: 'POST',
      body: JSON.stringify({ name: 'Thorne Test', ancestry: 'Dwarf', roleClass: 'Warden', motivation: 'Protect the barges' }),
    });
    assert.equal(j2.status, 201);

    const jFull = await mira.req(`/api/stories/${storyId}/characters`, {
      method: 'POST',
      body: JSON.stringify({ name: 'Mira Extra', ancestry: 'Sylph', roleClass: 'Envoy' }),
    });
    assert.equal(jFull.status, 409);
    check('atomic join, host play, duplicate guard, and capacity enforcement');

    // 5. Private story denial & invite unlock
    const privCreated = await elara.req('/api/stories', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Secret Ledger Test',
        premise: 'Hidden council notes beneath the stone counting-house.',
        mainQuest: 'Find the missing wax seal before sunrise.',
        isPrivate: true,
        maxPlayers: 3,
      }),
    });
    assert.equal(privCreated.status, 201);
    const privId = privCreated.data.story.id;
    const privCode = privCreated.data.invite.code;
    assert.ok(privCode);

    const deniedDirect = await mira.req(`/api/stories/${privId}`);
    assert.equal(deniedDirect.status, 403);
    assert.equal(deniedDirect.data.code, 'PRIVATE_STORY');

    const deniedExport = await mira.req(`/api/stories/${privId}/export?mode=full`);
    assert.equal(deniedExport.status, 403);

    const badUnlock = await mira.req(`/api/stories/${privId}/unlock`, {
      method: 'POST',
      body: JSON.stringify({ code: 'WRONG-CODE' }),
    });
    assert.equal(badUnlock.status, 403);

    const goodUnlock = await mira.req(`/api/stories/${privId}/unlock`, {
      method: 'POST',
      body: JSON.stringify({ code: privCode }),
    });
    assert.equal(goodUnlock.status, 200);

    const nowAllowed = await mira.req(`/api/stories/${privId}`);
    assert.equal(nowAllowed.status, 200);
    check('private story denial on direct link/export and invite unlock');

    // 6. Start story (non-host denied, host succeeds)
    const nonHostStart = await thorne.req(`/api/stories/${storyId}/start`, { method: 'POST' });
    assert.equal(nonHostStart.status, 403);
    const hostStart = await elara.req(`/api/stories/${storyId}/start`, { method: 'POST' });
    assert.equal(hostStart.status, 200);
    assert.equal(hostStart.data.story.status, 'active');
    check('host-only start story');

    // 7. Act, simulated 429 retry, and racing idempotency
    const retryActionId = 'act-retry-429-test';
    const rateLimited = await elara.req(`/api/stories/${storyId}/actions`, {
      method: 'POST',
      headers: { 'X-Simulate-429': 'true' },
      body: JSON.stringify({ clientActionId: retryActionId, content: 'I inspect the main bronze cog for bent teeth.' }),
    });
    assert.equal(rateLimited.status, 429);
    assert.equal(rateLimited.data.retryable, true);

    const [race1, race2] = await Promise.all([
      elara.req(`/api/stories/${storyId}/actions`, {
        method: 'POST',
        body: JSON.stringify({ clientActionId: retryActionId, content: 'I inspect the main bronze cog for bent teeth.' }),
      }),
      elara.req(`/api/stories/${storyId}/actions`, {
        method: 'POST',
        body: JSON.stringify({ clientActionId: retryActionId, content: 'I inspect the main bronze cog for bent teeth.' }),
      }),
    ]);
    assert.equal(race1.status, 201);
    assert.ok(race2.status === 200 || race2.status === 201);
    assert.equal(race1.data.actionMessage.id, race2.data.actionMessage.id);

    const replay = await elara.req(`/api/stories/${storyId}/actions`, {
      method: 'POST',
      body: JSON.stringify({ clientActionId: retryActionId, content: 'I inspect the main bronze cog for bent teeth.' }),
    });
    assert.equal(replay.status, 200);
    assert.equal(replay.data.idempotent, true);

    // Verify per-tab header strictly ignores cookies and emits no Set-Cookie
    const tabDemoRes = await fetch(`${srv.baseUrl}/api/auth/demo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Eventfy-Tab-Auth': '1' },
      body: JSON.stringify({ handle: 'elara', tabScoped: true }),
    });
    assert.equal(tabDemoRes.status, 200);
    assert.equal(tabDemoRes.headers.get('set-cookie'), null, 'Tab-scoped demo login must not set a shared cookie');
    const cookieIgnored = await fetch(`${srv.baseUrl}/api/me`, {
      headers: { Cookie: `eventfy_session=${authE.data.token}`, 'X-Eventfy-Tab-Auth': '1' },
    });
    const cookieIgnoredData = await cookieIgnored.json();
    assert.equal(cookieIgnoredData.user, null, 'Tab-scoped request without tab token must ignore shared cookies');

    // Verify 429 pending draft persists across reload and is private to its author
    const pendingId = 'act-pending-after-reload';
    const rl2 = await elara.req(`/api/stories/${storyId}/actions`, {
      method: 'POST',
      headers: { 'X-Simulate-429': 'true' },
      body: JSON.stringify({ clientActionId: pendingId, content: 'I measure the river depth before retrying.' }),
    });
    assert.equal(rl2.status, 429);

    const afterAct = await elara.req(`/api/stories/${storyId}`);
    const actionsMatching = afterAct.data.messages.filter((m) => m.clientActionId === retryActionId);
    assert.equal(actionsMatching.length, 1);
    check('durable clientActionId, simulated 429 retry, tab isolation, and racing idempotency');

    // 8. Reload persistence (restart server on same DATA_DIR)
    await srv.close();
    srv = await startServer(dataDir);
    const reloaded = await elara.req(`/api/stories/${storyId}`);
    assert.equal(reloaded.status, 200);
    assert.equal(reloaded.data.messages.filter((m) => m.role === 'action').length, 1);
    assert.ok(reloaded.data.pendingActions.some((p) => p.clientActionId === pendingId), 'Author must see failed pending draft after reload');
    const reloadedThorne = await thorne.req(`/api/stories/${storyId}`);
    assert.ok(!reloadedThorne.data.pendingActions.some((p) => p.clientActionId === pendingId), 'Other author must not see private pending draft');
    // Retry the saved 429 action after reload
    const retriedAfterReload = await elara.req(`/api/stories/${storyId}/actions`, {
      method: 'POST',
      body: JSON.stringify({ clientActionId: pendingId, content: 'I measure the river depth before retrying.' }),
    });
    assert.equal(retriedAfterReload.status, 201);
    check('persistence & retry after server reload/restart');

    // 9. Second identity acts + karma on peer (self-karma blocked)
    const thorneAct = await thorne.req(`/api/stories/${storyId}/actions`, {
      method: 'POST',
      body: JSON.stringify({ clientActionId: 'act-thorne-1', content: 'I brace the iron lever with my shoulder.' }),
    });
    assert.equal(thorneAct.status, 201);
    const elaraActionId = race1.data.actionMessage.id;

    const selfKarma = await elara.req(`/api/messages/${elaraActionId}/karma`, { method: 'POST' });
    assert.equal(selfKarma.status, 400);

    const peerKarma = await thorne.req(`/api/messages/${elaraActionId}/karma`, { method: 'POST' });
    assert.equal(peerKarma.status, 200);
    assert.equal(peerKarma.data.message.karmaCount, 1);
    check('multi-player action & peer karma enforcement');

    // 10. Completion votes & host-only finish with Finale
    const vote1 = await thorne.req(`/api/stories/${storyId}/vote-complete`, { method: 'POST' });
    assert.equal(vote1.status, 200);
    assert.equal(vote1.data.completionVotes.length, 1);

    const nonHostFinish = await thorne.req(`/api/stories/${storyId}/complete`, { method: 'POST' });
    assert.equal(nonHostFinish.status, 403);

    const hostFinish = await elara.req(`/api/stories/${storyId}/complete`, { method: 'POST' });
    assert.equal(hostFinish.status, 200);
    assert.equal(hostFinish.data.story.status, 'completed');
    assert.ok(hostFinish.data.finale.isFinale);

    const actAfterFinish = await elara.req(`/api/stories/${storyId}/actions`, {
      method: 'POST',
      body: JSON.stringify({ clientActionId: 'act-blocked', content: 'Try acting after ending.' }),
    });
    assert.equal(actAfterFinish.status, 409);
    check('completion votes, host-only finale, and read-only lock');

    // 11. Export whole transcript vs narration only
    const expFull = await elara.req(`/api/stories/${storyId}/export?mode=full`);
    const expNarr = await elara.req(`/api/stories/${storyId}/export?mode=narration`);
    assert.equal(expFull.status, 200);
    assert.equal(expNarr.status, 200);
    assert.ok(expFull.data.messages.some((m) => m.role === 'action'));
    assert.ok(expNarr.data.messages.every((m) => m.role === 'narrator'));
    assert.ok(expFull.data.messages.length > expNarr.data.messages.length);
    check('export whole transcript and narration only');

    // 12. Clone for fresh cast
    const cloned = await elara.req(`/api/stories/${storyId}/clone`, { method: 'POST' });
    assert.equal(cloned.status, 201);
    assert.equal(cloned.data.story.clonedFrom, storyId);
    assert.equal(cloned.data.story.characterCount, 0);
    check('clone story into fresh cast');

    // 13. Restart story (unconfirmed rejected, confirmed preserves setup and cast)
    const unconfirmed = await elara.req(`/api/stories/${storyId}/restart`, {
      method: 'POST',
      body: JSON.stringify({ confirm: false }),
    });
    assert.equal(unconfirmed.status, 400);

    const restarted = await elara.req(`/api/stories/${storyId}/restart`, {
      method: 'POST',
      body: JSON.stringify({ confirm: true }),
    });
    assert.equal(restarted.status, 200);
    assert.equal(restarted.data.story.status, 'open');
    assert.equal(restarted.data.story.characterCount, 2);
    const afterRestart = await elara.req(`/api/stories/${storyId}`);
    assert.equal(afterRestart.data.messages.length, 1);
    assert.equal(afterRestart.data.messages[0].role, 'narrator');
    check('confirmed restart preserves setup and cast');

    // 14. Archive & leaderboard
    const archived = await elara.req(`/api/stories/${storyId}/archive`, { method: 'POST' });
    assert.equal(archived.status, 200);
    assert.equal(archived.data.story.status, 'archived');

    const lb = await mira.req('/api/leaderboard');
    assert.equal(lb.status, 200);
    assert.ok(lb.data.entries.length >= 4);
    check('archive story and leaderboard aggregation');

    console.log(`\nEventfy v2 API Test Suite (${results.length} checks):`);
    for (const line of results) console.log(`  ${line}`);
  } finally {
    await srv.close();
    await fs.rm(dataDir, { recursive: true, force: true });
  }
}

run().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
