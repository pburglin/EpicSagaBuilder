import assert from 'node:assert/strict';
import narrate from '../netlify/functions/narrate.mjs';

Object.assign(process.env, {
  VITE_SUPABASE_URL: 'https://db.invalid', VITE_SUPABASE_ANON_KEY: 'public-test',
  VITE_LLM_API_ENDPOINT: 'https://model.invalid/chat', VITE_LLM_API_KEY: 'dummy-key',
  VITE_LLM_MODEL_NAME: 'test-model', VITE_LLM_MAX_TOKENS: '123', VITE_LLM_STORY_TEMPERATURE: '0.65',
  VITE_LLM_SYSTEM_PROMPT: 'Narrate', VITE_USE_MOCK_LLM: 'false',
  VITE_LLM_SUMMARY_TOKENS: '42', VITE_LLM_SUMMARY_TEMPERATURE: '0.2',
});
delete process.env.LLM_API_KEY;
let rateLimited = false;
const calls = [];
globalThis.fetch = async (url, options) => {
  const target = new URL(url);
  if (target.hostname === 'model.invalid') {
    assert.equal(options.headers.Authorization, 'Bearer dummy-key');
    calls.push(JSON.parse(options.body));
    if (rateLimited) return new Response('', { status: 429, headers: { 'Retry-After': '17' } });
    return Response.json({ choices: [{ message: { content: 'New chapter' } }] });
  }
  assert.equal(target.hostname, 'db.invalid');
  switch (target.pathname) {
    case '/auth/v1/user': return Response.json({ id: 'reader' });
    case '/rest/v1/stories': return Response.json([{ title: 'Test', status: 'active', created_by: 'host', story_context: 'Earlier events' }]);
    case '/rest/v1/characters': return Response.json([{ name: 'Hero', user_id: 'reader' }]);
    case '/rest/v1/story_messages': return Response.json(Array.from({ length: 24 }, () => ({ content: 'An old turn' })));
    default: throw Error('Unexpected URL ' + url);
  }
};
const send = (finale = false) => narrate(new Request('https://example.invalid/', {
  method: 'POST', headers: { Authorization: 'Bearer test-token' }, body: JSON.stringify({ id: 'test', content: 'Search', finale })
}));
assert.equal((await narrate(new Request('https://example.invalid/', { method: 'POST' }))).status, 401);
assert.equal((await send(true)).status, 403);
assert.equal(calls.length, 0);
const response = await send();
assert.equal(response.status, 200);
assert.deepEqual(await response.json(), { provider: 'test-model', summary: 'New chapter', narration: 'New chapter' });
assert.equal(calls[0].max_tokens, 42);
assert.equal(calls[0].temperature, 0.2);
assert.equal(calls[1].max_tokens, 123);
assert.equal(calls[1].temperature, 0.65);
assert.match(calls[1].messages[0].content, /^Narrate /);
assert.match(calls[1].messages[0].content, /concise/i);
assert.match(calls[1].messages[1].content, /Hero: Search/);
rateLimited = true;
const retry = await send();
assert.equal(retry.status, 429);
assert.equal(retry.headers.get('Retry-After'), '17');
process.env.VITE_USE_MOCK_LLM = 'true';
assert.equal((await (await send()).json()).provider, 'mock');
console.log('Netlify narration and v1 settings passed');

Object.assign(process.env, {
  VITE_USE_MOCK_LLM: 'false',
  VITE_LLM1_API_ENDPOINT: 'https://model.invalid/chat',
  VITE_LLM1_MODEL_NAME: 'A',
  LLM1_API_KEY: 'dummy-key',
  VITE_LLM3_API_ENDPOINT: 'https://model.invalid/chat',
  VITE_LLM3_MODEL_NAME: 'B',
  LLM3_API_KEY: 'dummy-key',
  VITE_LLM3_MAX_HISTORY: '3',
  VITE_LLM3_SYSTEM_PROMPT: 'Alternative narrator',
});
const originalFetch = globalThis.fetch;
globalThis.fetch = (url, options) => {
  if (new URL(url).hostname === 'model.invalid') rateLimited = JSON.parse(options.body).model === 'A';
  return originalFetch(url, options);
};
assert.equal((await (await send()).json()).provider, 'B');
assert.deepEqual(calls.slice(-2).map(c => c.model), ['A', 'B']);
assert.match(calls.at(-1).messages[0].content, /^Alternative narrator /);
assert.match(calls.at(-1).messages[0].content, /concise/i);
assert.equal(calls.at(-1).messages[1].content.match(/An old turn/g).length, 3);
const count = calls.length;
assert.equal((await (await send()).json()).provider, 'B');
assert.equal(calls.length, count + 1);
console.log('Hosted 429 failover passed');

// Regression: hostedApi safely parses HTML timeout, empty 200, malformed 200 JSON, and preserves 429 Retry-After
const { build } = await import('vite');
const bundle = await build({
  configFile: false, envFile: false, logLevel: 'error', build: {
    lib: { entry: 'src/lib/hostedApi.ts', formats: ['es'] }, write: false, minify: false,
  },
});
const { hostedApi } = await import('data:text/javascript;base64,' + Buffer.from(bundle[0].output[0].code).toString('base64'));
const fakeDb = {
  auth: { getSession: async () => ({ data: { session: { user: { id: 'reader' }, access_token: 'tok' } } }) },
  rpc: async (name) => {
    if (name === 'eventfy_read') {
      return {
        data: [{
          id: 's1', title: 'Test', description: 'P', main_quest: 'Q', starting_scene: 'S',
          character_classes: [], character_races: [], max_authors: 4, is_private: false,
          status: 'active', v2_phase: 'active', created_at: '2026-01-01T00:00:00Z',
          total: 0, actions: 0, cast: [{ id: 'c1', story_id: 's1', user_id: 'reader', name: 'Hero', race: 'Human', class: 'Scout', description: '', status: 'active', created_at: '2026-01-01T00:00:00Z' }],
          messages: [], invites: [], votes: [],
        }],
      };
    }
    throw new Error('unexpected rpc ' + name);
  },
};
const client = hostedApi(fakeDb);
const cases = [
  { res: () => new Response('<html><body>504 Gateway Time-out</body></html>', { status: 504 }), status: 504, noLeak: '<html' },
  { res: () => new Response('', { status: 200 }), status: 502 },
  { res: () => Response.json({ ok: true }), status: 502 },
  { res: () => Response.json({ narration: '   ', provider: 'x' }), status: 502 },
  { res: () => new Response('rate limit', { status: 429, headers: { 'Retry-After': '19' } }), status: 429, retryAfter: 19 },
];
for (const c of cases) {
  globalThis.fetch = async () => c.res();
  await assert.rejects(
    () => client.submitAction('s1', { clientActionId: 'cid-1', content: 'Look' }),
    (err) => {
      assert.equal(err.status, c.status);
      assert.equal(err.retryable, true);
      if (c.retryAfter) assert.equal(err.retryAfterSeconds, c.retryAfter);
      if (c.noLeak) assert.ok(!err.message.includes(c.noLeak), 'must not expose raw HTML');
      return true;
    }
  );
}
// Finale failure must not claim the move is "saved"
globalThis.fetch = async () => new Response('<html>504</html>', { status: 504 });
await assert.rejects(
  () => client.completeStory('s1'),
  (err) => err.status === 504 && err.retryable === true && !/saved/i.test(err.message)
);

// Streaming hosted narrate.mjs test: Accept text/event-stream delivers deltas progressively before done
const enc = new TextEncoder();
const origFetchForDb = globalThis.fetch;
globalThis.fetch = async (url, options) => {
  const target = new URL(url);
  if (target.hostname === 'model.invalid') {
    const body = new ReadableStream({
      async start(controller) {
        controller.enqueue(enc.encode('data: {"choices":[{"delta":{"reasoning":"secret"}}]}\n\n'));
        controller.enqueue(enc.encode('data: {"choices":[{"delta":{"content":"First "}}]}\n\n'));
        await new Promise((r) => setTimeout(r, 15));
        controller.enqueue(enc.encode('data: {"choices":[{"delta":{"content":"part."},"finish_reason":"stop"}]}\n\n'));
        controller.enqueue(enc.encode('data: [DONE]\n\n'));
        controller.close();
      },
    });
    return new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
  }
  return origFetchForDb(url, options);
};
// Restore db mock for narrate()
globalThis.fetch = async (url, options) => {
  const target = new URL(url);
  if (target.hostname === 'model.invalid') {
    const body = new ReadableStream({
      async start(controller) {
        controller.enqueue(enc.encode('data: {"choices":[{"delta":{"reasoning":"secret"}}]}\n\n'));
        controller.enqueue(enc.encode('data: {"choices":[{"delta":{"content":"First "}}]}\n\n'));
        await new Promise((r) => setTimeout(r, 15));
        controller.enqueue(enc.encode('data: {"choices":[{"delta":{"content":"part."},"finish_reason":"stop"}]}\n\n'));
        controller.enqueue(enc.encode('data: [DONE]\n\n'));
        controller.close();
      },
    });
    return new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
  }
  switch (target.pathname) {
    case '/auth/v1/user': return Response.json({ id: 'reader' });
    case '/rest/v1/stories': return Response.json([{ title: 'Test', status: 'active', created_by: 'host', story_context: '' }]);
    case '/rest/v1/characters': return Response.json([{ name: 'Hero', user_id: 'reader' }]);
    case '/rest/v1/story_messages': return Response.json([]);
    default: throw new Error('Unexpected URL ' + url);
  }
};
const sseRes = await narrate(new Request('https://example.invalid/', {
  method: 'POST',
  headers: { Authorization: 'Bearer test-token', Accept: 'text/event-stream' },
  body: JSON.stringify({ id: 'test', content: 'Open gate' }),
}));
assert.equal(sseRes.status, 200);
assert.match(sseRes.headers.get('content-type') || '', /text\/event-stream/);
const sseText = await sseRes.text();
assert.ok(!sseText.includes('secret'), 'reasoning deltas must never be forwarded');
assert.ok(sseText.includes('event: delta') && sseText.includes('First ') && sseText.includes('part.'));
assert.ok(sseText.includes('event: done'));

// Hosted client interruption clears partial via onReset and never calls DB write RPC
let resetCalled = false;
const receivedDeltas = [];
let rpcWrites = 0;
const streamClient = hostedApi({
  auth: { getSession: async () => ({ data: { session: { user: { id: 'reader' }, access_token: 'tok' } } }) },
  rpc: async (name) => {
    if (name === 'eventfy_write') { rpcWrites++; throw new Error('must not write partial'); }
    return {
      data: [{
        id: 's1', title: 'Test', description: 'P', main_quest: 'Q', starting_scene: 'S',
        character_classes: [], character_races: [], max_authors: 4, is_private: false,
        status: 'active', v2_phase: 'active', created_at: '2026-01-01T00:00:00Z',
        total: 0, actions: 0, cast: [{ id: 'c1', story_id: 's1', user_id: 'reader', name: 'Hero', race: 'Human', class: 'Scout', description: '', status: 'active', created_at: '2026-01-01T00:00:00Z' }],
        messages: [], invites: [], votes: [],
      }],
    };
  },
});
globalThis.fetch = async () => new Response(
  enc.encode('event: delta\ndata: {"text":"Partial..."}\n\nevent: error\ndata: {"error":"Interrupted","status":502}\n\n'),
  { status: 200, headers: { 'Content-Type': 'text/event-stream' } }
);
await assert.rejects(
  () => streamClient.submitAction(
    's1',
    { clientActionId: 'cid-int', content: 'Look' },
    { onDelta: (d) => receivedDeltas.push(d), onReset: () => { resetCalled = true; } }
  ),
  (err) => err.status === 502 && err.retryable === true
);
assert.deepEqual(receivedDeltas, ['Partial...']);
assert.equal(resetCalled, true, 'must clear partial draft on interruption');
assert.equal(rpcWrites, 0, 'must never persist partial output to DB');

console.log('Hosted response parsing, HTML timeout, malformed 2xx, finale message, 429 Retry-After, and streaming passed');
