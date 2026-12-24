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

// Streaming regressions: delayed incremental delivery, split UTF-8, reasoning stripped, interruption, JSON fallback, unsupported stream retry
const enc = new TextEncoder();
const makeSseResponse = (chunks, delayMs = 0) => new Response(new ReadableStream({
  async start(controller) {
    for (const c of chunks) {
      if (delayMs) await new Promise((r) => setTimeout(r, delayMs));
      controller.enqueue(typeof c === 'string' ? enc.encode(c) : c);
    }
    controller.close();
  },
}), { status: 200, headers: { 'Content-Type': 'text/event-stream; charset=utf-8' } });

// 1. Split 3-byte UTF-8 em-dash (e2 80 94) across chunks + reasoning delta ignored + delayed delivery
const utf8Event = enc.encode('data: {"choices":[{"delta":{"content":"Dawn — calm’s end"}}]}\n\n');
const splitIdx = utf8Event.indexOf(0x80); // mid-codepoint byte!
const streamPool = profiles({
  VITE_LLM1_API_ENDPOINT: 'https://stream.invalid/chat',
  LLM1_API_KEY: 'skey',
  VITE_LLM1_MODEL_NAME: 'streamer',
});
const deltas = [];
const timestamps = [];
globalThis.fetch = async (url, options) => {
  assert.equal(JSON.parse(options.body).stream, true);
  return makeSseResponse([
    ': keep-alive\n\n',
    'data: {"choices":[{"delta":{"reasoning":"hidden thought","reasoning_content":"also hidden"}}]}\n\n',
    utf8Event.slice(0, splitIdx),
    utf8Event.slice(splitIdx),
    'data: {"choices":[{"delta":{"content":"."},"finish_reason":"stop"}]}\n\n',
    'data: [DONE]\n\n',
  ], 15);
};
const streamed = await complete(streamPool, () => [{ role: 'user', content: 'Go' }], {
  stream: true,
  deadline: Date.now() + 5000,
  onDelta: (d) => { deltas.push(d); timestamps.push(performance.now()); },
});
assert.equal(deltas.join(''), 'Dawn — calm’s end.');
assert.equal(streamed.text, 'Dawn — calm’s end.');
assert.ok(deltas.length >= 2 && timestamps[1] > timestamps[0], 'must emit deltas incrementally before completion');

// 2. Interruption without [DONE] or finish_reason throws emitted:true
const partial = [];
globalThis.fetch = async () => makeSseResponse([
  'data: {"choices":[{"delta":{"content":"Halfway"}}]}\n\n',
]);
await assert.rejects(
  () => complete(streamPool, () => [], { stream: true, deadline: Date.now() + 5000, onDelta: (d) => partial.push(d) }),
  (err) => err.status === 502 && err.emitted === true
);
assert.deepEqual(partial, ['Halfway']);

// 3. Provider ignoring stream:true returns JSON -> works and emits via onDelta
const jsonDeltas = [];
globalThis.fetch = async () => Response.json({ choices: [{ message: { content: 'Non-stream reply' } }] });
const jsonFallback = await complete(streamPool, () => [], {
  stream: true,
  deadline: Date.now() + 5000,
  onDelta: (d) => jsonDeltas.push(d),
});
assert.equal(jsonFallback.text, 'Non-stream reply');
assert.deepEqual(jsonDeltas, ['Non-stream reply']);

// 4. Provider returning 400 unsupported stream flag retries once without stream:true
let streamRetryCount = 0;
globalThis.fetch = async (url, options) => {
  streamRetryCount++;
  const body = JSON.parse(options.body);
  if (streamRetryCount === 1) {
    assert.equal(body.stream, true);
    return new Response('Unsupported parameter: stream', { status: 400 });
  }
  assert.equal(body.stream, undefined);
  return Response.json({ choices: [{ message: { content: 'Retried non-stream' } }] });
};
const retried = await complete(streamPool, () => [], { stream: true, deadline: Date.now() + 5000 });
assert.equal(retried.text, 'Retried non-stream');
assert.equal(streamRetryCount, 2);

// 5. Reject explicit top-level error + [DONE], choice error, and abnormal finish_reason values
const badStreamCases = [
  { name: 'top-level error then DONE', chunks: ['data: {"choices":[{"delta":{"content":"Partial"}}]}\n\n', 'data: {"error":{"message":"upstream fail"}}\n\n', 'data: [DONE]\n\n'] },
  { name: 'choice error', chunks: ['data: {"choices":[{"delta":{"content":"Partial"},"error":{"message":"boom"}}]}\n\n', 'data: [DONE]\n\n'] },
  { name: 'finish_reason error', chunks: ['data: {"choices":[{"delta":{"content":"Partial"},"finish_reason":"error"}]}\n\n', 'data: [DONE]\n\n'] },
  { name: 'finish_reason content_filter', chunks: ['data: {"choices":[{"delta":{"content":"Partial"},"finish_reason":"content_filter"}]}\n\n', 'data: [DONE]\n\n'] },
  { name: 'finish_reason length', chunks: ['data: {"choices":[{"delta":{"content":"Truncated"},"finish_reason":"length"}]}\n\n', 'data: [DONE]\n\n'] },
  { name: 'finish_reason tool_calls', chunks: ['data: {"choices":[{"delta":{"content":"Calling"},"finish_reason":"tool_calls"}]}\n\n', 'data: [DONE]\n\n'] },
];
for (const tc of badStreamCases) {
  globalThis.fetch = async () => makeSseResponse(tc.chunks);
  await assert.rejects(
    () => complete(streamPool, () => [], { stream: true, deadline: Date.now() + 5000, onDelta: () => {} }),
    (err) => err.status === 502,
    `must reject ${tc.name}`
  );
}

console.log('Profile order, key isolation, history, cooldown, exhaustion, reasoning-off, failover and streaming passed');
