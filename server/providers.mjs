// Server only. No profile keys or endpoints are returned to the browser.
const cooldowns = new Map();
let preferred;
const integer = (value, min = 1) => value?.trim() && Number.isSafeInteger(+value) && +value >= min ? +value : undefined;
const temperature = value => value?.trim() && +value >= 0 && +value <= 2 ? +value : undefined;

export function profiles(env = process.env) {
  const ids = Object.keys(env)
    .map(name => /^VITE_LLM([1-9]\d*)_API_ENDPOINT$/.exec(name)?.[1])
    .filter(id => id && env['VITE_LLM' + id + '_API_ENDPOINT']?.trim())
    .sort((a, b) => a.length - b.length || a.localeCompare(b));
  if (!ids.length) ids.push('');
  return ids.flatMap(id => {
    const field = name => env['VITE_LLM' + id + '_' + name]?.trim();
    const setting = name => field(name) || env['VITE_LLM_' + name]?.trim();
    const key = env['LLM' + id + '_API_KEY']?.trim() || field('API_KEY') || (!id && env.MISTRAL_API_KEY);
    const endpoint = field('API_ENDPOINT') || (!id && (env.MISTRAL_ENDPOINT || (key && 'https://api.mistral.ai/v1/chat/completions')));
    const model = field('MODEL_NAME') || (!id && (env.MISTRAL_MODEL || 'mistral-small-latest'));
    if (!endpoint || !model || (!key && endpoint === 'https://api.mistral.ai/v1/chat/completions')) return [];
    if (!URL.canParse(endpoint) || !/^https?:\/\//i.test(endpoint)) return [];
    return [{
      identity: JSON.stringify([id, endpoint, model]), endpoint, key, model,
      maxHistory: integer(setting('MAX_HISTORY'), 0),
      maxTokens: integer(setting('MAX_TOKENS')),
      temperature: temperature(setting('STORY_TEMPERATURE')),
      systemPrompt: setting('SYSTEM_PROMPT'),
      summaryTokens: integer(setting('SUMMARY_TOKENS')) ?? 512,
      summaryTemperature: temperature(setting('SUMMARY_TEMPERATURE')) ?? 0.3,
      timeout: integer(setting('TIMEOUT_MS') || env.MISTRAL_TIMEOUT_MS),
    }];
  });
}

export function historyFor(lines, count) {
  return count === 0 ? [] : lines.slice(-count);
}

function retryTime(header) {
  const now = Date.now();
  const value = typeof header === 'string' ? header.trim() : '';
  const until = /^\d+(\.\d+)?$/.test(value) ? now + Number(value) * 1000 : Date.parse(value);
  return Number.isFinite(until) && until > now ? until : now + 30000;
}

export function resetCooldownsForTest() {
  cooldowns.clear();
  preferred = undefined;
}

function isOpenRouterEndpoint(endpoint) {
  try {
    const host = new URL(endpoint).hostname.toLowerCase();
    return host === 'openrouter.ai' || host.endsWith('.openrouter.ai');
  } catch {
    return false;
  }
}

function isFreeRouterModel(endpoint, model) {
  if (!isOpenRouterEndpoint(endpoint) || typeof model !== 'string') return false;
  const parts = model.trim().toLowerCase().split('/');
  return parts.length === 2 && parts[0] === 'openrouter' && parts[1] === 'free';
}

// Incremental UTF-8 SSE parser for OpenAI-compatible chat completion streams.
// Emits only public delta.content text; ignores reasoning tokens and comments.
// Requires explicit completion ([DONE] or finish_reason).
export async function parseChatCompletionStream(response, onDelta) {
  const reader = response.body?.getReader();
  if (!reader) throw Object.assign(new Error('Empty stream'), { status: 502 });

  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let dataLines = [];
  let text = '';
  let completed = false;
  let emitted = false;
  let abnormalFinish = null;

  const processEvent = () => {
    if (!dataLines.length) return;
    const raw = dataLines.join('\n').trim();
    dataLines = [];
    if (!raw) return;
    if (raw === '[DONE]') {
      completed = true;
      return;
    }
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw Object.assign(new Error('Malformed stream event'), { status: 502, emitted });
    }
    // Reject explicit top-level provider errors even if [DONE] follows.
    if (parsed?.error) {
      throw Object.assign(new Error('Narrator stream error'), { status: 502, emitted });
    }
    const choice = parsed?.choices?.[0];
    if (!choice) return;
    // Reject choice-level provider errors.
    if (choice.error) {
      throw Object.assign(new Error('Narrator stream error'), { status: 502, emitted });
    }
    // Forward ONLY public content string deltas (never reasoning / reasoning_content).
    const delta = choice.delta?.content;
    if (typeof delta === 'string' && delta.length > 0) {
      text += delta;
      emitted = true;
      onDelta?.(delta);
    }
    if (choice.finish_reason !== undefined && choice.finish_reason !== null) {
      const reason = String(choice.finish_reason).toLowerCase();
      if (reason === 'stop') {
        completed = true;
      } else {
        // Reject error, content_filter, length, tool_calls, or any non-normal termination.
        abnormalFinish = reason;
        throw Object.assign(new Error('Narrator stopped abnormally'), { status: 502, emitted });
      }
    }
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let nl;
      while ((nl = buffer.indexOf('\n')) !== -1) {
        let line = buffer.slice(0, nl);
        buffer = buffer.slice(nl + 1);
        if (line.endsWith('\r')) line = line.slice(0, -1);
        if (line === '') {
          processEvent();
          if (completed) break;
        } else if (line.startsWith(':')) {
          continue;
        } else if (line.startsWith('data:')) {
          dataLines.push(line.slice(5).trimStart());
        }
      }
      if (completed) break;
    }
    // Flush trailing bytes & line
    buffer += decoder.decode();
    if (buffer.length > 0 && !completed) {
      const line = buffer.endsWith('\r') ? buffer.slice(0, -1) : buffer;
      if (line.startsWith('data:')) dataLines.push(line.slice(5).trimStart());
    }
    if (!completed && dataLines.length > 0) processEvent();
  } finally {
    try {
      await reader.cancel();
    } catch {
      // ignore cancel errors
    }
  }

  if (!completed || abnormalFinish) {
    throw Object.assign(new Error('Stream interrupted before completion'), {
      status: 502,
      emitted,
    });
  }
  const trimmed = text.trim();
  if (!trimmed) {
    throw Object.assign(new Error('Empty narration'), {
      status: 502,
      emitted,
    });
  }
  return trimmed;
}

export async function complete(pool, build, { local = false, summary = false, deadline, stream = false, onDelta } = {}) {
  if (!pool.length) throw new Error('No narrator configured');
  const start = Math.max(0, pool.findIndex(p => p.identity === preferred));
  let rateLimitedCount = 0;
  let lastError;
  let attempted = 0;

  for (let offset = 0; offset < pool.length; offset++) {
    const index = (start + offset) % pool.length;
    const p = pool[index];
    if (cooldowns.get(p.identity) > Date.now()) {
      rateLimitedCount++;
      continue;
    }

    const remaining = deadline !== undefined ? deadline - Date.now() : Infinity;
    if (deadline !== undefined && remaining < 750) {
      lastError = Object.assign(new Error('Narrator timed out'), { status: 504 });
      break;
    }

    const isOr = isOpenRouterEndpoint(p.endpoint);
    const defaultTimeout = p.timeout ?? (isOr ? 22000 : local ? 15000 : 10000);
    const attemptTimeout = deadline !== undefined
      ? Math.max(500, Math.min(defaultTimeout, remaining - 250))
      : defaultTimeout;

    const headers = { 'Content-Type': 'application/json' };
    if (p.key) headers.Authorization = 'Bearer ' + p.key;

    let useStream = Boolean(stream && !summary);
    let retriedNonStream = false;

    const buildBody = (withStream) => {
      const requestPayload = {
        model: p.model,
        messages: build(p),
        max_tokens: summary ? p.summaryTokens : p.maxTokens ?? (local ? 340 : 1024),
        temperature: summary ? p.summaryTemperature : p.temperature ?? (local ? 0.75 : 0.7),
      };
      if (withStream) requestPayload.stream = true;
      if (isFreeRouterModel(p.endpoint, p.model)) {
        requestPayload.reasoning = { enabled: false };
      }
      return JSON.stringify(requestPayload);
    };

    attempted++;
    for (let attempt = 0; ; attempt++) {
      const innerRemaining = deadline !== undefined ? deadline - Date.now() : Infinity;
      if (deadline !== undefined && innerRemaining < 500) {
        lastError = Object.assign(new Error('Narrator timed out'), { status: 504 });
        break;
      }
      const timeoutMs = deadline !== undefined
        ? Math.max(500, Math.min(attemptTimeout, innerRemaining - 150))
        : attemptTimeout;

      let response;
      try {
        response = await fetch(p.endpoint, {
          method: 'POST', headers, body: buildBody(useStream), redirect: 'error',
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (error) {
        lastError = Object.assign(new Error('Narrator timed out'), {
          status: ['TimeoutError', 'AbortError'].includes(error?.name) ? 504 : 502,
        });
        if (local && !attempt && ['TimeoutError', 'AbortError'].includes(error?.name)) continue;
        preferred = pool[(index + 1) % pool.length].identity;
        break;
      }

      if (response.status === 429) {
        const until = retryTime(response.headers.get('retry-after'));
        cooldowns.set(p.identity, Math.max(cooldowns.get(p.identity) || 0, until));
        preferred = pool[(index + 1) % pool.length].identity;
        rateLimitedCount++;
        await response.body?.cancel();
        break;
      }

      // Retry once without stream:true if provider rejects the stream flag (400/422)
      if (useStream && !retriedNonStream && (response.status === 400 || response.status === 422)) {
        const errText = await response.text().catch(() => '');
        if (/stream/i.test(errText)) {
          useStream = false;
          retriedNonStream = true;
          continue;
        }
        lastError = Object.assign(new Error('Narrator request failed'), { status: 502 });
        preferred = pool[(index + 1) % pool.length].identity;
        break;
      }

      if (response.status === 404 || response.status >= 500) {
        lastError = Object.assign(new Error('Narrator request failed'), { status: response.status >= 500 ? 502 : 404 });
        await response.body?.cancel();
        if (local && !attempt && response.status >= 500) continue;
        preferred = pool[(index + 1) % pool.length].identity;
        break;
      }

      if (!response.ok) {
        await response.body?.cancel();
        lastError = Object.assign(new Error('Narrator request failed'), { status: 502 });
        preferred = pool[(index + 1) % pool.length].identity;
        break;
      }

      const contentType = (response.headers.get('content-type') || '').toLowerCase();
      if (useStream && contentType.includes('text/event-stream')) {
        let emittedDuringAttempt = false;
        try {
          const text = await parseChatCompletionStream(response, (delta) => {
            emittedDuringAttempt = true;
            onDelta?.(delta);
          });
          preferred = p.identity;
          return { text, provider: p.model };
        } catch (streamErr) {
          lastError = streamErr;
          preferred = pool[(index + 1) % pool.length].identity;
          // Once public deltas have been emitted to the client, do not silently concatenate another provider.
          if (emittedDuringAttempt || streamErr?.emitted) {
            throw Object.assign(new Error('Stream interrupted before completion'), { status: 502, emitted: true });
          }
          break;
        }
      }

      // Non-stream JSON response (or provider ignored stream:true)
      let payload;
      try {
        const raw = await response.text();
        payload = raw ? JSON.parse(raw) : null;
      } catch {
        lastError = Object.assign(new Error('Malformed narration response'), { status: 502 });
        preferred = pool[(index + 1) % pool.length].identity;
        break;
      }

      const content = payload?.choices?.[0]?.message?.content;
      const text = typeof content === 'string' ? content.trim() : '';
      if (!text) {
        lastError = Object.assign(new Error('Empty narration'), { status: 502 });
        preferred = pool[(index + 1) % pool.length].identity;
        break;
      }

      if (stream && onDelta) onDelta(text);
      preferred = p.identity;
      return { text, provider: p.model };
    }
  }

  if (rateLimitedCount > 0 && (attempted === 0 || rateLimitedCount >= pool.length)) {
    const earliest = pool.reduce((min, p) => Math.min(min, cooldowns.get(p.identity) || Infinity), Infinity);
    const retryAfterSeconds = Number.isFinite(earliest) ? Math.max(1, Math.ceil((earliest - Date.now()) / 1000)) : 30;
    throw Object.assign(new Error('All narrators are rate limited'), {
      status: 429, retryAfterSeconds,
    });
  }

  throw lastError || Object.assign(new Error('Narrator unavailable'), { status: 502 });
}
