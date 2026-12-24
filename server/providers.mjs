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

export async function complete(pool, build, { local = false, summary = false, deadline } = {}) {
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

    const requestPayload = {
      model: p.model,
      messages: build(p),
      max_tokens: summary ? p.summaryTokens : p.maxTokens ?? (local ? 340 : 1024),
      temperature: summary ? p.summaryTemperature : p.temperature ?? (local ? 0.75 : 0.7),
    };
    if (isFreeRouterModel(p.endpoint, p.model)) {
      requestPayload.reasoning = { enabled: false };
    }
    const body = JSON.stringify(requestPayload);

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
          method: 'POST', headers, body, redirect: 'error',
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (error) {
        lastError = Object.assign(new Error('Narrator timed out'), {
          status: ['TimeoutError', 'AbortError'].includes(error?.name) ? 504 : 502,
        });
        if (local && !attempt && ['TimeoutError', 'AbortError'].includes(error?.name)) continue;
        // Fail over to next provider within budget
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

      if (response.status === 404 || response.status >= 500) {
        lastError = Object.assign(new Error('Narrator request failed'), { status: response.status >= 500 ? 502 : 404 });
        await response.body?.cancel();
        if (local && !attempt && response.status >= 500) continue;
        // Fail over to next provider on 404 / 5xx
        preferred = pool[(index + 1) % pool.length].identity;
        break;
      }

      if (!response.ok) {
        await response.body?.cancel();
        lastError = Object.assign(new Error('Narrator request failed'), { status: 502 });
        preferred = pool[(index + 1) % pool.length].identity;
        break;
      }

      // Safely read and parse completion JSON so malformed/empty 2xx replies fail over cleanly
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

      preferred = p.identity;
      return { text, provider: p.model };
    }
  }

  // If every profile is rate-limited (either already cooling down or returned 429), surface 429 with Retry-After.
  if (rateLimitedCount > 0 && (attempted === 0 || rateLimitedCount >= pool.length)) {
    const earliest = pool.reduce((min, p) => Math.min(min, cooldowns.get(p.identity) || Infinity), Infinity);
    const retryAfterSeconds = Number.isFinite(earliest) ? Math.max(1, Math.ceil((earliest - Date.now()) / 1000)) : 30;
    throw Object.assign(new Error('All narrators are rate limited'), {
      status: 429, retryAfterSeconds,
    });
  }

  throw lastError || Object.assign(new Error('Narrator unavailable'), { status: 502 });
}
