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
console.log('Profile order, key isolation, history, cooldown, exhaustion and recovery passed');
