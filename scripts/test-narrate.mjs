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
assert.equal(calls[1].messages[0].content, 'Narrate');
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
assert.equal(calls.at(-1).messages[0].content, 'Alternative narrator');
assert.equal(calls.at(-1).messages[1].content.match(/An old turn/g).length, 3);
const count = calls.length;
assert.equal((await (await send()).json()).provider, 'B');
assert.equal(calls.length, count + 1);
console.log('Hosted 429 failover passed');
