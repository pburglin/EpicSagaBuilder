import assert from 'node:assert/strict';
import { profiles, complete } from '../server/providers.mjs';
import { generateNarration, generateFinale } from '../server/narrator.mjs';

const env = {
  VITE_LLM_API_KEY: 'legacy-only',
  VITE_LLM_MAX_TOKENS: '128',
  VITE_LLM100_API_ENDPOINT: 'http://localhost:4891/v1/chat/completions',
  VITE_LLM100_MODEL_NAME: 'local',
  VITE_LLM100_MAX_HISTORY: '0',
  VITE_LLM100_SYSTEM_PROMPT: 'Second prompt',
  VITE_LLM2_API_ENDPOINT: 'https://first.invalid/chat',
  VITE_LLM2_API_KEY: 'first-only',
  VITE_LLM2_MODEL_NAME: 'first',
  VITE_LLM2_MAX_TOKENS: '777',
  VITE_LLM2_MAX_HISTORY: '1',
};
const pool = profiles(env);
assert.deepEqual(pool.map(p => p.model), ['first', 'local']);
assert.equal(profiles({ MISTRAL_API_KEY: 'test' })[0].model, 'mistral-small-latest');
assert.equal(profiles({ VITE_LLM_API_ENDPOINT: 'http://localhost:4891/chat', VITE_LLM_MODEL_NAME: 'legacy' })[0].model, 'legacy');
Object.assign(process.env, env, { VITE_USE_MOCK_LLM: 'false' });
let now = Date.UTC(2026, 11, 22);
Date.now = () => now;
const calls = [];
let limitAll = false;
globalThis.fetch = async (url, options) => {
  const payload = JSON.parse(options.body);
  calls.push(payload);
  if (payload.model === 'first') {
    assert.equal(options.headers.Authorization, 'Bearer first-only');
    if (calls.length === 1) return new Response('', { status: 429, headers: { 'Retry-After': '15' } });
  } else {
    assert.equal(options.headers.Authorization, undefined);
    if (limitAll) return new Response('', { status: 429, headers: { 'Retry-After': new Date(now + 60_000).toUTCString() } });
  }
  return Response.json({ choices: [{ message: { content: 'Success' } }] });
};
const recentMessages = ['older', 'newest'].map(content => ({ characterName: 'Hero', content, role: 'action' }));
const params = {
  story: { title: 'Test', mainQuest: 'Explore' }, character: { name: 'Hero' },
  actionText: 'Move', recentMessages, messages: recentMessages, characters: [],
};
assert.equal((await generateNarration(params)).provider, 'local');
assert.equal(calls.length, 2);
assert.equal(calls[0].max_tokens, 777);
assert.match(calls[0].messages[1].content, /newest/);
assert.doesNotMatch(calls[0].messages[1].content, /older/);
assert.equal(calls[1].max_tokens, 128);
assert.match(calls[1].messages[0].content, /Second prompt/);
assert.doesNotMatch(calls[1].messages[1].content, /newest/);
limitAll = true;
await assert.rejects(complete(pool, () => []), err => err.status === 429 && err.retryAfterSeconds === 15);
assert.equal((await generateFinale(params)).provider, 'offline-narrator');
assert.equal(calls.length, 3);
now += 16000;
assert.equal((await generateFinale(params)).provider, 'first');
assert.equal(calls.length, 4);

// Failover regressions: free router reasoning disabled, 404, 5xx, empty, malformed JSON, timeout
const freeRouterModel = ['openrouter', 'free'].join('/');
const orPool = profiles({
  VITE_LLM1_API_ENDPOINT: 'https://openrouter.ai/synthetic-test/chat',
  LLM1_API_KEY: 'or-key',
  VITE_LLM1_MODEL_NAME: freeRouterModel,
  VITE_LLM2_API_ENDPOINT: 'https://m404.invalid/chat',
  LLM2_API_KEY: 'k2',
  VITE_LLM2_MODEL_NAME: 'missing-model',
  VITE_LLM3_API_ENDPOINT: 'https://m500.invalid/chat',
  LLM3_API_KEY: 'k3',
  VITE_LLM3_MODEL_NAME: 'broken-500',
  VITE_LLM4_API_ENDPOINT: 'https://badjson.invalid/chat',
  LLM4_API_KEY: 'k4',
  VITE_LLM4_MODEL_NAME: 'bad-json',
  VITE_LLM5_API_ENDPOINT: 'https://good.invalid/chat',
  LLM5_API_KEY: 'k5',
  VITE_LLM5_MODEL_NAME: 'good-final',
});
let orSawReasoningDisabled = false;
globalThis.fetch = async (url, options) => {
  const payload = JSON.parse(options.body);
  if (payload.model === freeRouterModel) {
    orSawReasoningDisabled = payload.reasoning?.enabled === false;
    // Simulate reasoning-only empty content reply
    return Response.json({ choices: [{ message: { content: '', reasoning: 'thinking...' } }] });
  }
  if (payload.model === 'missing-model') return new Response('not found', { status: 404 });
  if (payload.model === 'broken-500') return new Response('boom', { status: 503 });
  if (payload.model === 'bad-json') return new Response('<html>gateway</html>', { status: 200 });
  if (payload.model === 'good-final') return Response.json({ choices: [{ message: { content: 'Concise prose.' } }] });
  throw new Error('Unexpected model ' + payload.model);
};
const failover = await complete(orPool, () => [{ role: 'user', content: 'Act' }], { deadline: Date.now() + 10_000 });
assert.equal(orSawReasoningDisabled, true, 'free router must request reasoning disabled');
assert.equal(failover.provider, 'good-final');
assert.equal(failover.text, 'Concise prose.');

console.log('Profile order, key isolation, history, cooldown, exhaustion, reasoning-off and failover passed');
